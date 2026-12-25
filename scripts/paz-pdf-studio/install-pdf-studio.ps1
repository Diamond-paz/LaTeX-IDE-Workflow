<#
.SYNOPSIS
  Installs the standalone Zournal PDF Studio VS Code extension (paz-local.paz-pdf-studio)
  alongside the existing LaTeX Workshop PDF reader without modifying or removing it.

.DESCRIPTION
  Reversible & non-destructive. Deploys to both VS Code (~/.vscode/extensions) and
  Antigravity IDE (~/.antigravity-ide/extensions). To uninstall, simply remove the
  paz-local.paz-pdf-studio-1.0.0 directory from those extensions folders.
#>

param(
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pkg = Get-Content -LiteralPath (Join-Path $srcDir 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$extFolderName = "$($pkg.publisher).$($pkg.name)-$($pkg.version)"

$roots = @(
    @{ Name = 'VS Code';         Path = Join-Path $env:USERPROFILE '.vscode\extensions' },
    @{ Name = 'Antigravity IDE'; Path = Join-Path $env:USERPROFILE '.antigravity-ide\extensions' }
)

if ($Uninstall) {
    foreach ($r in $roots) {
        $dst = Join-Path $r.Path $extFolderName
        if (Test-Path $dst) {
            Remove-Item -LiteralPath $dst -Recurse -Force
            Write-Host "Removed $extFolderName from [$($r.Name)]" -ForegroundColor Yellow
        }
    }
    exit 0
}

if (-not (Test-Path (Join-Path $srcDir 'node_modules\pdf-lib'))) {
    Write-Host "Installing npm dependencies in $srcDir..." -ForegroundColor Cyan
    Push-Location $srcDir
    try {
        & npm.cmd install --omit=dev --no-audit --no-fund
    } finally {
        Pop-Location
    }
}

foreach ($r in $roots) {
    if (-not (Test-Path $r.Path)) { continue }
    $dst = Join-Path $r.Path $extFolderName
    if (Test-Path $dst) {
        Remove-Item -LiteralPath $dst -Recurse -Force
    }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null

    foreach ($item in @('package.json', 'src', 'media', 'node_modules')) {
        $from = Join-Path $srcDir $item
        if (Test-Path $from) {
            Copy-Item -LiteralPath $from -Destination (Join-Path $dst $item) -Recurse -Force
        }
    }
    Write-Host "Installed $extFolderName -> [$($r.Name)] $dst" -ForegroundColor Green
}
