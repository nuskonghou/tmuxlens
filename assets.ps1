$webAssets = [ordered]@{
    'TmuxLens.LICENSE'='LICENSE'
    'tmuxlens.png'='tmuxlens.png'
    'connection.png'='connection.png'
    'skyline.png'='skyline.png'
    'connection.css'='connection.css'
    'locale.js'='locale.js'
    'app.js'='app.js'
    'workspace.js'='workspace.js'
    'connect.js'='connect.js'
    'cluster.js'='cluster.js'
    'workspace.css'='workspace.css'
    'navigation.js'='navigation.js'
    'tasks.js'='tasks.js'
    'preview.js'='preview.js'
    'preview.css'='preview.css'
    'reading.js'='reading.js'
    'terminal.js'='terminal.js'
    'style.css'='style.css'
    'marked.js'='deps\marked\package\lib\marked.umd.js'
    'purify.js'='deps\purify\package\dist\purify.min.js'
    'katex.js'='deps\katex\package\dist\katex.min.js'
    'katex.css'='deps\katex\package\dist\katex.min.css'
    'auto-render.js'='deps\katex\package\dist\contrib\auto-render.min.js'
    'highlight.js'='deps\highlight\package\highlight.min.js'
    'highlight.css'='deps\highlight\package\styles\github-dark.min.css'
    'xterm.js'='deps\xterm\package\lib\xterm.js'
    'unicode.js'='deps\unicode\package\lib\addon-unicode11.js'
    'xterm.css'='deps\xterm\package\css\xterm.css'
}
foreach($font in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'deps\katex\package\dist\fonts') -File -Filter '*.woff2'){
    $webAssets['fonts/'+$font.Name]=$font.FullName
}
$licenseList=foreach($package in 'xterm','unicode','marked','purify','highlight','katex'){
    $base=Join-Path $PSScriptRoot "deps\$package\package"
    $meta=Get-Content -LiteralPath (Join-Path $base 'package.json') -Raw | ConvertFrom-Json
    "$($meta.name) $($meta.version)"
    [IO.File]::ReadAllText((Join-Path $base 'LICENSE'))
}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'licenses.txt'),($licenseList -join "`n`n"),[Text.UTF8Encoding]::new($false))
$webAssets['licenses.txt']='licenses.txt'
$resourceArgs = foreach ($pair in $webAssets.GetEnumerator()) {
    "/resource:$($pair.Value),$($pair.Key)"
}
