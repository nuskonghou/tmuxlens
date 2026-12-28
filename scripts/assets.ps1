$webAssets = [ordered]@{
    'TmuxLens.LICENSE'='LICENSE'
    'tmuxlens.png'='docs\assets\tmuxlens.png'
    'index.html'='src\ui\index.html'
    'remote.sh'='src\remote\remote.sh'
    'bridge.py'='src\remote\bridge.py'
    'connection.png'='src\ui\connection.png'
    'skyline.png'='src\ui\skyline.png'
    'connection.css'='src\ui\connection.css'
    'locale.js'='src\ui\locale.js'
    'app.js'='src\ui\app.js'
    'workspace.js'='src\ui\workspace.js'
    'connect.js'='src\ui\connect.js'
    'cluster.js'='src\ui\cluster.js'
    'workspace.css'='src\ui\workspace.css'
    'navigation.js'='src\ui\navigation.js'
    'tasks.js'='src\ui\tasks.js'
    'preview.js'='src\ui\preview.js'
    'windows.js'='src\ui\windows.js'
    'handoff.js'='src\ui\handoff.js'
    'preview.css'='src\ui\preview.css'
    'reading.js'='src\ui\reading.js'
    'history.js'='src\ui\history.js'
    'choices.js'='src\ui\choices.js'
    'terminal.js'='src\ui\terminal.js'
    'style.css'='src\ui\style.css'
    'marked.js'='vendor\marked\lib\marked.umd.js'
    'purify.js'='vendor\purify\dist\purify.min.js'
    'katex.js'='vendor\katex\dist\katex.min.js'
    'katex.css'='vendor\katex\dist\katex.min.css'
    'auto-render.js'='vendor\katex\dist\contrib\auto-render.min.js'
    'highlight.js'='vendor\highlight\highlight.min.js'
    'highlight.css'='vendor\highlight\styles\github-dark.min.css'
    'xterm.js'='vendor\xterm\lib\xterm.js'
    'unicode.js'='vendor\unicode\lib\addon-unicode11.js'
    'xterm.css'='vendor\xterm\css\xterm.css'
}
foreach($font in Get-ChildItem -LiteralPath (Join-Path $repoRoot 'vendor\katex\dist\fonts') -File -Filter '*.woff2'){
    $webAssets['fonts/'+$font.Name]=$font.FullName
}
$licenseList=foreach($package in 'xterm','unicode','marked','purify','highlight','katex'){
    $base=Join-Path $repoRoot "vendor\$package"
    $meta=Get-Content -LiteralPath (Join-Path $base 'package.json') -Raw | ConvertFrom-Json
    "$($meta.name) $($meta.version)"
    [IO.File]::ReadAllText((Join-Path $base 'LICENSE'))
}
[IO.File]::WriteAllText((Join-Path $repoRoot 'licenses.txt'),($licenseList -join "`n`n"),[Text.UTF8Encoding]::new($false))
$webAssets['licenses.txt']='licenses.txt'
$resourceArgs = foreach ($pair in $webAssets.GetEnumerator()) {
    "/resource:$($pair.Value),$($pair.Key)"
}
