<#
.SYNOPSIS
  重新生成中文字体子集（assets/fonts/*.woff2）。

.DESCRIPTION
  站点中文分两层，都是自托管子集，只打包「当前所有页面里出现过的字」：
    主用  霞鹜文楷 Lite（LXGW WenKai）  正文与标题，楷体笔锋
    兜底  思源宋体（Noto Serif SC）    文楷缺字时接住，比回落系统宋体好看

  新增文章出现生僻字时，先会由思源宋体兜住，观感不会突然掉档次；
  想让新字也进主字体，就跑一次本脚本。

  依赖：PowerShell 7+、pyftsubset（pip install fonttools brotli）、python。
        源字体首次运行会自动下载到 %TEMP%\fonts_src。

.EXAMPLE
  pwsh tools/build-fonts.ps1
  pwsh tools/build-fonts.ps1 -SiteDir .preview-site
#>
param(
  [string]$SiteDir = "",
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Stop"
$fontsDir = Join-Path $RepoRoot "assets\fonts"
$srcDir = Join-Path $env:TEMP "fonts_src"
New-Item -ItemType Directory -Force -Path $fontsDir, $srcDir | Out-Null

# ---- 1. 构建产物 ----
if (-not $SiteDir) {
  $SiteDir = Join-Path $RepoRoot ".preview-site"
  Write-Host "未指定 -SiteDir，先构建到 $SiteDir" -ForegroundColor Cyan
  Push-Location $RepoRoot
  $env:JEKYLL_NO_BUNDLER_REQUIRE = "true"
  ruby -e "gem 'jekyll'; load Gem.bin_path('jekyll','jekyll')" -- build --disable-disk-cache -d $SiteDir
  Pop-Location
}
if (-not (Test-Path $SiteDir)) { throw "找不到站点目录：$SiteDir" }

# ---- 2. 收集字符集：所有页面正文里的字符 + ASCII + 常用标点 ----
$set = [System.Collections.Generic.HashSet[char]]::new()
Get-ChildItem $SiteDir -Recurse -Filter *.html | ForEach-Object {
  $html = Get-Content $_.FullName -Raw -Encoding UTF8
  $html = [regex]::Replace($html, '(?s)<script.*?</script>|<style.*?</style>', ' ')
  $html = [regex]::Replace($html, '<[^>]+>', ' ')
  foreach ($ch in $html.ToCharArray()) { [void]$set.Add($ch) }
}
for ($i = 0x20; $i -le 0x7E; $i++) { [void]$set.Add([char]$i) }
# 中文引号不能写成字面量：PowerShell 会把 ‘ ’ 当成单引号定界符，只能用码点
$extra = @(
  0x2018, 0x2019, 0x201C, 0x201D, 0x2014, 0x2026, 0x00B7, 0x3000, 0x3001, 0x3002,
  0xFF0C, 0xFF1A, 0xFF1B, 0xFF01, 0xFF1F, 0xFF08, 0xFF09, 0xFF05, 0xFF5E,
  0x300A, 0x300B, 0x300C, 0x300D, 0x3010, 0x3011,
  0x00D7, 0x00F7, 0x00B0, 0x00B1, 0x2264, 0x2265, 0x2248, 0x2260,
  0x2190, 0x2191, 0x2192, 0x2193, 0x221A, 0x2211, 0x221E,
  0x0391, 0x0394, 0x03A9, 0x03B1, 0x03B2, 0x03B3, 0x03B4, 0x03BB, 0x03BC,
  0x03C0, 0x03C3, 0x03B8, 0x03C9, 0x2103
)
foreach ($p in $extra) { [void]$set.Add([char]$p) }

$charsFile = Join-Path $srcDir "chars.txt"
$union = -join ($set | Sort-Object)
[System.IO.File]::WriteAllText($charsFile, $union, (New-Object System.Text.UTF8Encoding($false)))
$hanCount = ($set | Where-Object { [int]$_ -ge 0x4E00 -and [int]$_ -le 0x9FFF }).Count
Write-Host ("字符集：{0} 个字符（其中汉字 {1} 个）" -f $set.Count, $hanCount)

# ---- 3. 字体清单 ----
# 每项：源文件 URL、临时文件名、字重、输出名
$families = @(
  @{
    name = "霞鹜文楷 Lite"
    jobs = @(
      @{ url = "https://github.com/lxgw/LxgwWenKai-Lite/releases/download/v1.530/LXGWWenKaiLite-Regular.ttf"; file = "LXGWWenKaiLite-Regular.ttf"; weight = "400"; out = "lxgw-wenkai-400.woff2" },
      @{ url = "https://github.com/lxgw/LxgwWenKai-Lite/releases/download/v1.530/LXGWWenKaiLite-Medium.ttf"; file = "LXGWWenKaiLite-Medium.ttf"; weight = "500"; out = "lxgw-wenkai-500.woff2" }
    )
  },
  @{
    name = "思源宋体"
    jobs = @(
      @{ url = "https://raw.githubusercontent.com/notofonts/noto-cjk/main/Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf"; file = "NotoSerifSC-Regular.otf"; weight = "400"; out = "noto-serif-sc-400.woff2" },
      @{ url = "https://raw.githubusercontent.com/notofonts/noto-cjk/main/Serif/SubsetOTF/SC/NotoSerifSC-SemiBold.otf"; file = "NotoSerifSC-SemiBold.otf"; weight = "600"; out = "noto-serif-sc-600.woff2" }
    )
  }
)

# ---- 4. 下载、子集化 ----
foreach ($fam in $families) {
  Write-Host ("`n[{0}]" -f $fam.name) -ForegroundColor Cyan
  foreach ($job in $fam.jobs) {
    $src = Join-Path $srcDir $job.file
    if (-not (Test-Path $src)) {
      Write-Host ("  下载 {0} ..." -f $job.file)
      Invoke-WebRequest -Uri $job.url -OutFile $src -UseBasicParsing
    }
    $outPath = Join-Path $fontsDir $job.out
    & pyftsubset $src "--output-file=$outPath" --flavor=woff2 "--text-file=$charsFile" `
      "--layout-features=kern,liga,clig,calt,palt,halt,locl,ccmp,mark,mkmk" `
      "--drop-tables+=DSIG" --no-hinting
    $kb = [math]::Round((Get-Item $outPath).Length / 1024, 1)
    Write-Host ("  {0}  {1} KB" -f $job.out, $kb) -ForegroundColor Green
  }
}
Write-Host "`n完成。构建站点确认字形后提交 assets/fonts/。" -ForegroundColor Green
