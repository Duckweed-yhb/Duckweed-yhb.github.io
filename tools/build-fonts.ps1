<#
.SYNOPSIS
  重新生成中文衬线字体子集（assets/fonts/noto-serif-sc-*.woff2）。

.DESCRIPTION
  站点正文用的是自托管的思源宋体子集，只包含「当前所有页面里出现过的字」，
  两个字重合计约 870 KB。新增文章出现生僻字时会自动回落到本机宋体，
  观感会有个别字不齐；想补回来就跑一次本脚本。

  依赖：Windows PowerShell 7+、pyftsubset（pip install fonttools brotli）、
        python。源字体首次运行会自动下载到 %TEMP%\fonts_src。

.EXAMPLE
  pwsh tools/build-fonts.ps1
  pwsh tools/build-fonts.ps1 -SiteDir .preview-site
#>
param(
  # 已构建好的站点目录；不给就先跑一次 jekyll build 到 .preview-site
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

# ---- 2. 源字体 ----
$base = "https://raw.githubusercontent.com/notofonts/noto-cjk/main/Serif/SubsetOTF/SC"
$weights = @(@{ name = "Regular"; num = "400" }, @{ name = "SemiBold"; num = "600" })
foreach ($w in $weights) {
  $otf = Join-Path $srcDir "NotoSerifSC-$($w.name).otf"
  if (-not (Test-Path $otf)) {
    Write-Host "下载 NotoSerifSC-$($w.name).otf ..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri "$base/NotoSerifSC-$($w.name).otf" -OutFile $otf -UseBasicParsing
  }
}

# ---- 3. 收集字符集：所有页面正文里的字符 + ASCII + 常用标点 ----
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
Write-Host ("字符集：{0} 个字符（其中汉字约 {1} 个）" -f $set.Count, ($set | Where-Object { [int]$_ -ge 0x4E00 -and [int]$_ -le 0x9FFF }).Count)

# ---- 4. 子集化 ----
foreach ($w in $weights) {
  $otf = Join-Path $srcDir "NotoSerifSC-$($w.name).otf"
  $out = Join-Path $fontsDir "noto-serif-sc-$($w.num).woff2"
  & pyftsubset $otf "--output-file=$out" --flavor=woff2 "--text-file=$charsFile" `
    "--layout-features=kern,liga,clig,calt,palt,halt,locl,ccmp,mark,mkmk" `
    "--drop-tables+=DSIG" --no-hinting
  $kb = [math]::Round((Get-Item $out).Length / 1024, 1)
  Write-Host ("  noto-serif-sc-{0}.woff2  {1} KB" -f $w.num, $kb) -ForegroundColor Green
}
Write-Host "完成。构建站点确认字形后提交 assets/fonts/。" -ForegroundColor Green
