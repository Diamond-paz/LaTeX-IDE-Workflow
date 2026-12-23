# =============================================================================
# Undo Windows Defender Exclusions added by add-defender-exclusions.ps1
# Run as Administrator
# =============================================================================

param(
    [string[]]$ExtraPaths = @()
)

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Host "Re-launching with Administrator privileges (UAC prompt)..." -ForegroundColor Yellow
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$paths = @(
    (Join-Path $env:LOCALAPPDATA "Programs\MiKTeX"),
    (Join-Path $env:LOCALAPPDATA "MiKTeX"),
    (Join-Path $env:APPDATA "MiKTeX"),
    "C:\Strawberry",
    $repoRoot
) + $ExtraPaths

$processes = @(
    "pdflatex.exe",
    "xelatex.exe",
    "lualatex.exe",
    "latexmk.exe",
    "perl.exe"
)

foreach ($p in $paths) {
    Remove-MpPreference -ExclusionPath $p -ErrorAction SilentlyContinue
    Write-Host "Removed folder exclusion:  $p" -ForegroundColor Yellow
}

foreach ($proc in $processes) {
    Remove-MpPreference -ExclusionProcess $proc -ErrorAction SilentlyContinue
    Write-Host "Removed process exclusion: $proc" -ForegroundColor Yellow
}

Write-Host "`nAll LaTeX Defender exclusions removed." -ForegroundColor Cyan
Read-Host "Press Enter to close"
