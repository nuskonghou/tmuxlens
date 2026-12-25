param([switch]$Release)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
  throw 'The .NET Framework x64 compiler is missing. Install .NET Framework 4.8 on Windows x64.'
}
$wv = Join-Path $PSScriptRoot 'wv\lib\net462'
$loader=Join-Path $PSScriptRoot 'wv\runtimes\win-x64\native\WebView2Loader.dll'
$target = 'PaneDesk.exe'
if ($Release) {
  $dist = [IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'dist'))
  $target = Join-Path $dist.FullName $target
}
$source = 'Desk.cs'
if(-not (Test-Path -LiteralPath 'pane.ico')){
  Add-Type -AssemblyName System.Drawing
  $bitmap=[System.Drawing.Bitmap]::new(64,64)
  $graphics=[System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $path=[System.Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddArc(2,2,26,26,180,90)
  $path.AddArc(36,2,26,26,270,90)
  $path.AddArc(36,36,26,26,0,90)
  $path.AddArc(2,36,26,26,90,90)
  $path.CloseFigure()
  $graphics.FillPath([System.Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(16,102,81)),$path)
  $pen=[Drawing.Pen]::new([Drawing.Color]::White,5)
  $pen.StartCap=$pen.EndCap=[Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawLine($pen,17,21,28,32)
  $graphics.DrawLine($pen,28,32,17,43)
  $graphics.DrawLine($pen,33,43,47,43)
  $icon=[Drawing.Icon]::FromHandle($bitmap.GetHicon())
  $file=[IO.File]::Create((Join-Path $PSScriptRoot 'pane.ico'))
  $icon.Save($file)
  $file.Dispose()
  $icon.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}
$opts=@('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/win32icon:pane.ico',"/out:$target",'/r:System.Web.Extensions.dll','/r:System.Core.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll')
foreach ($library in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
  $full = Join-Path $wv $library
  $opts+="/r:$full"
  $opts+="/resource:$full,$library"
}
. (Join-Path $PSScriptRoot 'assets.ps1')
$opts += $resourceArgs
foreach ($asset in 'bridge.py','index.html','wv\LICENSE.txt','wv\NOTICE.txt',$loader) {
  $opts+="/resource:$asset,$([IO.Path]::GetFileName($asset))"
}
& $compiler @opts $source
if($LASTEXITCODE) {throw "C# compile failed: $LASTEXITCODE"}
Get-Item -LiteralPath $target | Select-Object Name, Length
