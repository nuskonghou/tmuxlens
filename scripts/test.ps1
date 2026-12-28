# The app runs on .NET Framework, which PowerShell 7 cannot load.
#Requires -PSEdition Desktop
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
& node --test tests/reader.test.js tests/locale.test.js tests/connect.test.js tests/docs.test.js tests/terminal.test.js tests/windows.test.js tests/handoff.test.js
if ($LASTEXITCODE) { throw 'Interface tests failed.' }
if ($CheckPython) {
    & python -c "import pathlib; compile(pathlib.Path('src/remote/bridge.py').read_bytes(), 'bridge.py', 'exec')"
    if ($LASTEXITCODE) { throw 'Invalid Python in bridge.py.' }
    & python -B tests/test_setup.py
    if ($LASTEXITCODE) { throw 'Remote setup tests failed.' }
    & python -B tests/test_compat.py
    if ($LASTEXITCODE) { throw 'Server compatibility tests failed.' }
    & python -B tests/test_terminal.py
    if ($LASTEXITCODE) { throw 'Terminal tests failed.' }
    & python -B tests/test_windows.py
    if ($LASTEXITCODE) { throw 'Window tests failed.' }
    & python -B tests/test_handoff.py
    if ($LASTEXITCODE) { throw 'Handoff tests failed.' }
}

# Verify the shipped resources against the checkout without starting a UI or SSH session.
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($binary))
# A watch can succeed while every screen is silently discarded by the SSH reader.
$filter = $assembly.GetType('Connection').GetMethod('IsBridgePacket', [Reflection.BindingFlags]'NonPublic,Static')
foreach ($case in @(
    @('{"id":3,"stream":1,"lines":["ok"]}', $true, $false, 3),
    @('{"w":80,"lines":["ok"],"id":3,"stream":1}', $true, $false, 3),
    # Request 90000000 of window 5 no longer fits into 32 bits.
    @('{"id":5760000005,"ok":true}', $true, $false, 5),
    @('{"panes":[],"ready":true}', $true, $true, 0),
    @('{"ready":false}', $true, $false, 0),
    @('{"notice":"banner"}', $false, $false, 0),
    @('{invalid}', $false, $false, 0),
    @('Welcome', $false, $false, 0)
)) {
    $parameters = [object[]]@($case[0], $false, 0)
    if ($filter.Invoke($null, $parameters) -ne $case[1] -or $parameters[1] -ne $case[2] -or $parameters[2] -ne $case[3]) {
        throw "Unexpected SSH packet handling for $($case[0])"
    }
}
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
