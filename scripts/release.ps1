param(
    [Parameter(Mandatory)]
    [ValidatePattern('^v?[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?$')]
    [string]$Version,
    [switch]$CheckPython
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
& (Join-Path $PSScriptRoot 'build.ps1') -Release
& (Join-Path $PSScriptRoot 'test.ps1') -CheckPython:$CheckPython

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dist = Join-Path $repoRoot 'dist'
$filename = 'TmuxLens-v' + ($Version -replace '^v','') + '-win-x64.zip'
$archive = Join-Path $dist $filename

# Only these files go into the portable download, even in a working tree with local data.
$notices = foreach ($file in @('licenses.txt', 'vendor\purify\LICENSE-MPL', 'vendor\webview2\LICENSE.txt', 'vendor\webview2\NOTICE.txt')) {
    [IO.File]::ReadAllText((Join-Path $repoRoot $file))
}
$stream = [IO.File]::Create($archive)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $dist 'TmuxLens.exe'), 'TmuxLens.exe')
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $repoRoot 'LICENSE'), 'LICENSE')
        $notice = $zip.CreateEntry('THIRD-PARTY-NOTICES.txt')
        $writer = [IO.StreamWriter]::new($notice.Open(), [Text.UTF8Encoding]::new($false))
        try { $writer.WriteLine(($notices -join [Environment]::NewLine)) }
        finally { $writer.Dispose() }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }

$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
$sums = Join-Path $dist 'SHA256SUMS.txt'
[IO.File]::WriteAllText($sums, "$hash  $filename" + [Environment]::NewLine, [Text.Encoding]::ASCII)
Get-Item -LiteralPath $archive,$sums | Select-Object Name,Length
