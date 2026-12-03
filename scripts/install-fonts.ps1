<#
.SYNOPSIS
  Installs the bundled Middle-Earth custom fonts (fonts/*.ttf, fonts/*.otf)
  into the current Windows user's Fonts folder (no administrator rights needed)
  and refreshes MiKTeX's fontconfig cache for XeLaTeX.
#>

$ErrorActionPreference = 'Stop'
$repoRoot  = Split-Path -Parent $PSScriptRoot
$fontsSrc  = Join-Path $repoRoot 'fonts'
$fontsDest = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Fonts'
$regPath   = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts'

if (-not (Test-Path $fontsSrc)) {
    Write-Warning "Fonts directory not found at $fontsSrc — skipping."
    exit 0
}

New-Item -ItemType Directory -Force -Path $fontsDest | Out-Null
if (-not (Test-Path $regPath)) {
    New-Item -Path $regPath -Force | Out-Null
}

$fontFiles = Get-ChildItem -Path $fontsSrc -File | Where-Object { $_.Extension -match '^\.(ttf|otf)$' }
$installed = 0

foreach ($f in $fontFiles) {
    $destPath = Join-Path $fontsDest $f.Name
    Copy-Item -LiteralPath $f.FullName -Destination $destPath -Force
    $suffix = if ($f.Extension -ieq '.otf') { '(OpenType)' } else { '(TrueType)' }
    $regName = "$($f.BaseName) $suffix"
    Set-ItemProperty -Path $regPath -Name $regName -Value $destPath
    $installed++
}

Write-Host "Installed $installed font file(s) -> $fontsDest"

$fcCache = Get-Command 'fc-cache' -ErrorAction SilentlyContinue
if ($fcCache) {
    Write-Host "Refreshing MiKTeX/XeLaTeX font cache (fc-cache -f)..."
    & $fcCache.Source -f
    Write-Host "Font cache refreshed."
} else {
    Write-Warning "fc-cache not found on PATH yet. Install MiKTeX and restart your terminal, then run 'fc-cache -f'."
}
