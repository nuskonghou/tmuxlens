param([switch]$Release)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
  throw 'The .NET Framework x64 compiler is missing. Install .NET Framework 4.8 on Windows x64.'
}
$wv = Join-Path $PSScriptRoot 'wv\lib\net462'
$loader=Join-Path $PSScriptRoot 'wv\runtimes\win-x64\native\WebView2Loader.dll'
$target = 'TmuxLens.exe'
if ($Release) {
  $dist = [IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'dist'))
  $target = Join-Path $dist.FullName $target
}
$source = 'Desk.cs'
$opts=@('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/win32icon:pane.ico',"/out:$target",'/r:System.Web.Extensions.dll','/r:System.Core.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll')
foreach ($library in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
  $full = Join-Path $wv $library
  $opts+="/r:$full"
  $opts+="/resource:$full,$library"
}
. (Join-Path $PSScriptRoot 'assets.ps1')
$opts += $resourceArgs
foreach ($asset in 'bridge.py','remote.sh','index.html','wv\LICENSE.txt','wv\NOTICE.txt',$loader) {
  $opts+="/resource:$asset,$([IO.Path]::GetFileName($asset))"
}
& $compiler @opts $source
if($LASTEXITCODE) {throw "C# compile failed: $LASTEXITCODE"}
Get-Item -LiteralPath $target | Select-Object Name, Length
