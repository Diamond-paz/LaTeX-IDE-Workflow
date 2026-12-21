<#
.SYNOPSIS
  Installs the bundled local extension `paz-local.latex-dollar-autoclose` AND
  patches LaTeX Workshop's `syntax/latex-language-configuration.json` with
  native `$` auto-closing/surrounding pairs for both VS Code and Antigravity IDE.

.DESCRIPTION
  Safe & idempotent — re-run this script anytime LaTeX Workshop updates.
#>

$ErrorActionPreference = 'Stop'
$srcDir = $PSScriptRoot
$pkg = Get-Content -LiteralPath (Join-Path $srcDir 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$extFolderName = "$($pkg.publisher).$($pkg.name)-$($pkg.version)"

$roots = @(
    @{ Name = 'VS Code';         Path = Join-Path $env:USERPROFILE '.vscode\extensions' },
    @{ Name = 'Antigravity IDE'; Path = Join-Path $env:USERPROFILE '.antigravity-ide\extensions' }
)

$patchPy = @'
import json, sys
from pathlib import Path

cfg_path = Path(sys.argv[1])
data = json.loads(cfg_path.read_text(encoding='utf-8'))

acp = data.setdefault('autoClosingPairs', [])
if ['\\$', ''] not in acp:
    acp.append(['\\$', ''])
if ['$', '$'] not in acp:
    acp.append(['$', '$'])

sp = data.setdefault('surroundingPairs', [])
if ['$', '$'] not in sp:
    sp.append(['$', '$'])

acb = data.get('autoCloseBefore', ';:.,={}])>\\` \n\t')
if '$' not in acb:
    data['autoCloseBefore'] = acb + '$'

cfg_path.write_text(json.dumps(data, indent='\t', ensure_ascii=False) + '\n', encoding='utf-8')
'@

foreach ($r in $roots) {
    if (-not (Test-Path $r.Path)) { continue }

    # 1. Remove older versions and install / update the local extension folder
    Get-ChildItem -Path $r.Path -Directory -Filter "$($pkg.publisher).$($pkg.name)-*" -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -ne $extFolderName } |
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    $destExt = Join-Path $r.Path $extFolderName
    New-Item -ItemType Directory -Force -Path $destExt | Out-Null
    Copy-Item -LiteralPath (Join-Path $srcDir 'package.json') -Destination (Join-Path $destExt 'package.json') -Force
    Copy-Item -LiteralPath (Join-Path $srcDir 'extension.js') -Destination (Join-Path $destExt 'extension.js') -Force
    Write-Output "Installed $extFolderName -> [$($r.Name)] $destExt"

    # 2. Patch LaTeX Workshop's syntax/latex-language-configuration.json (with .bak backup)
    $lwExts = Get-ChildItem -Path $r.Path -Directory -Filter 'james-yu.latex-workshop*' -ErrorAction SilentlyContinue
    foreach ($lw in $lwExts) {
        $langCfg = Join-Path $lw.FullName 'syntax\latex-language-configuration.json'
        if (-not (Test-Path $langCfg)) { continue }
        $bakPath = "$langCfg.dollar.bak"
        if (-not (Test-Path $bakPath)) {
            Copy-Item -LiteralPath $langCfg -Destination $bakPath -Force
        }
        python -c $patchPy $langCfg
        Write-Output "Patched latex-language-configuration.json -> [$($r.Name)] $($lw.Name)"
    }
}
