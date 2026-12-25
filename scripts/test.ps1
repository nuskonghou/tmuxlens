param([switch]$CheckPython)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$binary = Join-Path $repoRoot 'dist\TmuxLens.exe'
if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) {
    throw 'Run .\scripts\build.ps1 -Release before testing.'
}
if ([Diagnostics.FileVersionInfo]::GetVersionInfo($binary).ProductName -cne 'TmuxLens') {
    throw 'The executable must identify itself as TmuxLens in Windows.'
}

. (Join-Path $PSScriptRoot 'assets.ps1')
foreach ($file in $webAssets.Values) {
    if ($file -like 'src\ui\*.js') {
        & node --check $file
        if ($LASTEXITCODE) { throw "Invalid JavaScript in $file" }
    }
}
foreach ($file in 'docs/site.js','docs/animation.js') {
    & node --check $file
    if ($LASTEXITCODE) { throw "Invalid JavaScript in $file" }
}
& node --test tests/reader.test.js tests/locale.test.js tests/connect.test.js tests/docs.test.js
if ($LASTEXITCODE) { throw 'Interface tests failed.' }
if ($CheckPython) {
    & python -c "import pathlib; compile(pathlib.Path('src/remote/bridge.py').read_bytes(), 'bridge.py', 'exec')"
    if ($LASTEXITCODE) { throw 'Invalid Python in bridge.py.' }
    & python -B tests/test_setup.py
    if ($LASTEXITCODE) { throw 'Remote setup tests failed.' }
    & python -B tests/test_compat.py
    if ($LASTEXITCODE) { throw 'Server compatibility tests failed.' }
}

# Verify the shipped resources against the checkout without starting a UI or SSH session.
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($binary))
foreach ($file in @(
    'vendor\webview2\LICENSE.txt', 'vendor\webview2\NOTICE.txt',
    'vendor\webview2\lib\net462\Microsoft.Web.WebView2.Core.dll',
    'vendor\webview2\lib\net462\Microsoft.Web.WebView2.WinForms.dll',
    'vendor\webview2\runtimes\win-x64\native\WebView2Loader.dll'
)) {
    $webAssets[[IO.Path]::GetFileName($file)] = $file
}
$page = Get-Content -LiteralPath $webAssets['index.html'] -Raw -Encoding UTF8
foreach ($match in [regex]::Matches($page, '<(?:script|link|img)\b[^>]*?(?:src|href)="([^"]+)"')) {
    $name = $match.Groups[1].Value
    if (-not $webAssets.Contains($name)) { throw "Unregistered page resource: $name" }
}
$connectionCss = Get-Content -LiteralPath $webAssets['connection.css'] -Raw -Encoding UTF8
foreach ($match in [regex]::Matches($connectionCss, 'url\("([^"]+)"\)')) {
    if (-not $webAssets.Contains($match.Groups[1].Value)) { throw "Unregistered connection artwork: $($match.Groups[1].Value)" }
}
foreach ($entry in $webAssets.GetEnumerator()) {
    $stream = $assembly.GetManifestResourceStream($entry.Key)
    if (-not $stream) { throw "Missing resource: $($entry.Key)" }
    try { $actual = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash }
    finally { $stream.Dispose() }
    $expected = (Get-FileHash -Algorithm SHA256 -LiteralPath $entry.Value).Hash
    if ($actual -ne $expected) { throw "Outdated resource: $($entry.Key)" }
}
Write-Output "Verified $($webAssets.Count) embedded resources."
