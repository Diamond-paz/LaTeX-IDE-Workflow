<#
.SYNOPSIS
  Installs the bundled local extension `paz-local.latex-dollar-autoclose`
  (including ink-server.js + local pdf-lib dependency), registers it in
  extensions.json, AND patches LaTeX Workshop's `latex-language-configuration.json`
  with native `$` auto-closing pairs for both VS Code and Antigravity IDE.

.DESCRIPTION
  Safe & idempotent -- re-run this script anytime LaTeX Workshop updates or on a new PC.
#>

param(
    [switch]$PatchLangOnly
)

$ErrorActionPreference = 'Stop'
$srcDir = $PSScriptRoot
$repoRoot = Split-Path -Parent (Split-Path -Parent $srcDir)
$pkg = Get-Content -LiteralPath (Join-Path $srcDir 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$extFolderName = "$($pkg.publisher).$($pkg.name)-$($pkg.version)"

# Ensure pdf-lib is installed locally (zero global packages)
if (-not $PatchLangOnly -and -not (Test-Path (Join-Path $srcDir 'node_modules\pdf-lib'))) {
    $npmCmd = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
    if ($npmCmd) {
        Push-Location $srcDir
        try {
            & $npmCmd.Source install --no-audit --no-fund --omit=dev
        } finally {
            Pop-Location
        }
    } else {
        Write-Warning "npm not found -- PDF ink _annotated.pdf export requires Node.js/npm (npm install in scripts/latex-dollar-autoclose)."
    }
}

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

$regPy = @'
import json, sys
from pathlib import Path

ext_json = Path(sys.argv[1])
ext_id = sys.argv[2]
ver = sys.argv[3]
folder_name = sys.argv[4]
dest_path = sys.argv[5]

if not ext_json.exists():
    sys.exit(0)
data = json.loads(ext_json.read_text(encoding='utf-8'))
norm_fs = dest_path
if len(norm_fs) > 1 and norm_fs[1] == ':':
    norm_fs = norm_fs[0].lower() + norm_fs[1:]
loc = {
    '$mid': 1,
    'fsPath': norm_fs,
    '_sep': 1,
    'external': 'file:///' + norm_fs[0].lower() + '%3A' + norm_fs[2:].replace('\\', '/'),
    'path': '/' + norm_fs.replace('\\', '/'),
    'scheme': 'file',
}
found = False
for item in data:
    if item.get('identifier', {}).get('id') == ext_id:
        item['version'] = ver
        item['relativeLocation'] = folder_name
        item['location'] = loc
        found = True
if not found:
    data.append({
        'identifier': {'id': ext_id},
        'version': ver,
        'location': loc,
        'relativeLocation': folder_name,
    })
ext_json.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
'@

foreach ($r in $roots) {
    if (-not (Test-Path $r.Path)) { continue }

    if (-not $PatchLangOnly) {
        # 1. Populate the new version folder FIRST, update extensions.json, THEN prune older versions
        #    so VS Code's running sharedProcess doesn't fire onDidRemoveExtensions mid-upgrade.
        $destExt = Join-Path $r.Path $extFolderName
        New-Item -ItemType Directory -Force -Path $destExt | Out-Null
        Copy-Item -LiteralPath (Join-Path $srcDir 'package.json') -Destination (Join-Path $destExt 'package.json') -Force
        Copy-Item -LiteralPath (Join-Path $srcDir 'extension.js') -Destination (Join-Path $destExt 'extension.js') -Force
        if (Test-Path (Join-Path $srcDir 'ink-server.js')) {
            Copy-Item -LiteralPath (Join-Path $srcDir 'ink-server.js') -Destination (Join-Path $destExt 'ink-server.js') -Force
        }
        if (Test-Path (Join-Path $srcDir 'xopp-codec.js')) {
            Copy-Item -LiteralPath (Join-Path $srcDir 'xopp-codec.js') -Destination (Join-Path $destExt 'xopp-codec.js') -Force
        }
        if (Test-Path (Join-Path $srcDir 'block-context.js')) {
            Copy-Item -LiteralPath (Join-Path $srcDir 'block-context.js') -Destination (Join-Path $destExt 'block-context.js') -Force
        }
        if (Test-Path (Join-Path $srcDir 'dollar-logic.js')) {
            Copy-Item -LiteralPath (Join-Path $srcDir 'dollar-logic.js') -Destination (Join-Path $destExt 'dollar-logic.js') -Force
        }
        if (Test-Path (Join-Path $srcDir 'delimiter-nav.js')) {
            Copy-Item -LiteralPath (Join-Path $srcDir 'delimiter-nav.js') -Destination (Join-Path $destExt 'delimiter-nav.js') -Force
        }
        $instSrc = Join-Path $repoRoot 'config\latex-dictation.instructions.md'
        if (Test-Path $instSrc) {
            Copy-Item -LiteralPath $instSrc -Destination (Join-Path $destExt 'latex-dictation.instructions.md') -Force
        }
        # Save local repo root pointer so extension.js can auto-heal after LaTeX Workshop updates
        [System.IO.File]::WriteAllText((Join-Path $destExt 'repo-root.txt'), $repoRoot, (New-Object System.Text.UTF8Encoding $false))
        $nmSrc = Join-Path $srcDir 'node_modules'
        $nmDest = Join-Path $destExt 'node_modules'
        if (Test-Path $nmSrc) {
            if (Test-Path $nmDest) { Remove-Item -Recurse -Force $nmDest }
            Copy-Item -LiteralPath $nmSrc -Destination $nmDest -Recurse -Force
        }
        $extJson = Join-Path $r.Path 'extensions.json'
        if (Test-Path $extJson) {
            $regPy | python - $extJson "$($pkg.publisher).$($pkg.name)" $pkg.version $extFolderName $destExt
        }
        Get-ChildItem -Path $r.Path -Directory -Filter "$($pkg.publisher).$($pkg.name)-*" -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne $extFolderName } |
            Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
        Write-Output "Installed $extFolderName -> [$($r.Name)] $destExt"
    }

    # 2. Patch LaTeX Workshop's syntax/latex-language-configuration.json
    $lwExts = Get-ChildItem -Path $r.Path -Directory -Filter 'james-yu.latex-workshop*' -ErrorAction SilentlyContinue
    foreach ($lw in $lwExts) {
        $langCfg = Join-Path $lw.FullName 'syntax\latex-language-configuration.json'
        if (-not (Test-Path $langCfg)) { continue }
        $bakPath = "$langCfg.dollar.bak"
        if (-not (Test-Path $bakPath)) {
            Copy-Item -LiteralPath $langCfg -Destination $bakPath -Force
        }
        $patchPy | python - $langCfg
        Write-Output "Patched latex-language-configuration.json -> [$($r.Name)] $($lw.Name)"
    }
}

# Refresh separated inline snippets & templates-catalog.json in deployed extension folders
$syncPy = Join-Path $repoRoot 'scripts\sync-snippets.py'
if (-not $PatchLangOnly -and (Test-Path $syncPy)) {
    python $syncPy --target both | Out-Null
    Write-Output "Refreshed templates-catalog.json & inline-only latex.json"
}
