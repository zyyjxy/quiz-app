# 把最新的单文件网页同步进 iOS 资源目录。
#
#   .\scripts\sync-web.ps1                 # 用 dist\刷题.html（混淆版）
#   .\scripts\sync-web.ps1 -Plain          # 用 dist\刷题-明文题库.html
#
# 说明：iOS 壳只认 QuizApp\www\index.html 这一个文件。网页本身是自包含的
# （CSS / JS / 题库全部内联），所以这里只做一次拷贝，不需要额外的资源清单。

[CmdletBinding()]
param(
    [switch]$Plain
)

$ErrorActionPreference = 'Stop'

$iosRoot = Split-Path -Parent $PSScriptRoot
$appRoot = Split-Path -Parent $iosRoot
$distDir = Join-Path $appRoot 'dist'
$target = Join-Path $iosRoot 'QuizApp\www\index.html'

$source = if ($Plain) {
    Join-Path $distDir '刷题-明文题库.html'
} else {
    Join-Path $distDir '刷题.html'
}

if (-not (Test-Path $source)) {
    throw "找不到源文件：$source`n先跑 node _dist\build-dist.js 生成 dist 产物。"
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
Copy-Item $source $target -Force

$bytes = (Get-Item $target).Length
Write-Host ("已同步 {0} -> {1} ({2:N0} bytes)" -f (Split-Path -Leaf $source), $target, $bytes)
