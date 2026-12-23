# =============================================================================
# Optional Windows Defender Exclusions for Faster LaTeX Compilation on Windows
# Run as Administrator (Right-click -> Run with PowerShell as Administrator)
# Undo anytime with: scripts\remove-defender-exclusions.ps1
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
    if (Test-Path $p) {
        Add-MpPreference -ExclusionPath $p
        Write-Host "Excluded folder:  $p" -ForegroundColor Green
    }
}

foreach ($proc in $processes) {
    Add-MpPreference -ExclusionProcess $proc
    Write-Host "Excluded process: $proc" -ForegroundColor Green
}

Write-Host "`nDone! LaTeX builds should now be ~0.3-0.6s faster on every save." -ForegroundColor Cyan
Read-Host "Press Enter to close"
