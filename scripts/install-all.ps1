<#
.SYNOPSIS
  One-command Windows installer for the LaTeX in VS Code & Antigravity IDE workflow.

.DESCRIPTION
  Safely installs and syncs:
    1. MiKTeX auto-install setting ([MPM]AutoInstall=1)
    2. LaTeX Workshop settings (merged cleanly into settings.json with backup)
    3. Conflict-free LaTeX-Mode keybindings (appended at bottom of keybindings.json with backup)
    4. All 22 templates + 12 inline snippets (via scripts/sync-snippets.py)
    5. Bundled Middle-Earth fonts (via scripts/install-fonts.ps1)
    6. Live 6-theme GPU PDF.js viewer patch + 2x HiDPI + themed scrollbars (via scripts/pdf-themes/install-pdf-themes.ps1)
    7. LaTeX Smart Math Helper local extension ($/$$ auto-close, 36 Greek & 9 math wrappers) + language config patch
    8. LaTeX Workshop $$...$$ Math Preview patch (via scripts/patch-math-preview.py)

.PARAMETER Target
  Which IDE(s) to configure: Both (default), VSCode, or Antigravity.

.PARAMETER IncludeIdePreferences
  Also merge the optional editor theme/UX preferences (Better Selenized Light,
  Catppuccin Macchiato, zoom, italic keywords, AI completion policy) and general shortcuts.

.PARAMETER SkipFonts
  Skip installing the bundled Tolkien/Middle-Earth fonts.

.PARAMETER SkipPdfThemes
  Skip patching LaTeX Workshop's built-in PDF.js viewer.

.PARAMETER SkipDollarAutoClose
  Skip installing the local Smart Math Helper ($/$$ auto-close & Greek) extension and language-configuration patch.

.PARAMETER SkipMathPreviewPatch
  Skip patching LaTeX Workshop's find.js for $$...$$ Math Preview support.

.PARAMETER DryRun
  Print what would be changed without modifying any files.
#>

param(
    [ValidateSet('Both', 'VSCode', 'Antigravity')]
    [string]$Target = 'Both',
    [switch]$IncludeIdePreferences,
    [switch]$SkipFonts,
    [switch]$SkipPdfThemes,
    [switch]$SkipDollarAutoClose,
    [switch]$SkipMathPreviewPatch,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$repoRoot  = Split-Path -Parent $PSScriptRoot
$configDir = Join-Path $repoRoot 'config'
$stamp     = Get-Date -Format 'yyyyMMdd-HHmmss'

Write-Host "=== LaTeX IDE Workflow Installer ===" -ForegroundColor Cyan
Write-Host "Repo root: $repoRoot"
Write-Host "Target IDE(s): $Target | IncludeIdePreferences: $IncludeIdePreferences | DryRun: $DryRun`n"

# --- 1. Check Toolchain Prerequisites ---
Write-Host "[1/8] Checking local TeX & script toolchain..." -ForegroundColor Yellow
$requiredCmds = @('pdflatex', 'xelatex', 'latexmk', 'perl', 'python')
$missing = @()
foreach ($cmd in $requiredCmds) {
    $found = Get-Command $cmd -ErrorAction SilentlyContinue
    if ($found) {
        Write-Host "  [OK] $cmd -> $($found.Source)" -ForegroundColor Green
    } else {
        Write-Host "  [MISSING] $cmd" -ForegroundColor Red
        $missing += $cmd
    }
}
if ($missing.Count -gt 0) {
    Write-Warning "Missing tools: $($missing -join ', '). See docs/REBUILD_FROM_SCRATCH.md Step 1 to install MiKTeX, Strawberry Perl, and Python."
}

$initexmf = Get-Command 'initexmf' -ErrorAction SilentlyContinue
if ($initexmf -and -not $DryRun) {
    & $initexmf.Source --set-config-value "[MPM]AutoInstall=1" 2>$null
    Write-Host "  [OK] MiKTeX on-the-fly package install enabled ([MPM]AutoInstall=1)" -ForegroundColor Green
}

# --- Helper: Resolve IDE user directories ---
$ideTargets = @()
if ($Target -in @('Both', 'VSCode')) {
    $ideTargets += @{ Name = 'VS Code'; Key = 'vscode'; UserDir = Join-Path $env:APPDATA 'Code\User' }
}
if ($Target -in @('Both', 'Antigravity')) {
    $ideTargets += @{ Name = 'Antigravity IDE'; Key = 'antigravity'; UserDir = Join-Path $env:APPDATA 'Antigravity IDE\User' }
}

# --- Helper: Strip JSONC comments/trailing commas safely via Python ---
function Invoke-JsonMerge {
    param(
        [string]$TargetPath,
        [string[]]$SourcePaths,
        [string]$Mode # 'settings' or 'keybindings'
    )
    $pyCode = @'
import json, re, sys
from pathlib import Path

mode = sys.argv[1]
target_path = Path(sys.argv[2])
sources = [Path(p) for p in sys.argv[3:]]

def strip_jsonc(text: str) -> str:
    # Remove // line comments and /* */ block comments outside strings
    pattern = r'("(?:\\.|[^"\\])*")|//[^\r\n]*|/\*[\s\S]*?\*/'
    cleaned = re.sub(pattern, lambda m: m.group(1) if m.group(1) else '', text)
    # Remove trailing commas before } or ]
    cleaned = re.sub(r',(\s*[}\]])', r'\1', cleaned)
    return cleaned

if target_path.exists():
    raw = target_path.read_text(encoding='utf-8')
    base = json.loads(strip_jsonc(raw)) if raw.strip() else ({} if mode == 'settings' else [])
else:
    base = {} if mode == 'settings' else []

if mode == 'settings':
    for src in sources:
        patch = json.loads(src.read_text(encoding='utf-8'))
        for k, v in patch.items():
            if isinstance(v, dict) and isinstance(base.get(k), dict):
                base[k].update(v)
            else:
                base[k] = v
else:
    # Keybindings: deduplicate by (key, command, when) and keep LaTeX bindings at the BOTTOM
    def sig(item):
        return (item.get('key', '').lower(), item.get('command', ''), item.get('when', ''))
    incoming = []
    for src in sources:
        incoming.extend(json.loads(src.read_text(encoding='utf-8')))
    incoming_sigs = {sig(x) for x in incoming}
    base = [x for x in base if sig(x) not in incoming_sigs]
    base.extend(incoming)

target_path.parent.mkdir(parents=True, exist_ok=True)
target_path.write_text(json.dumps(base, indent=4, ensure_ascii=False) + '\n', encoding='utf-8')
'@
    python -c $pyCode $Mode $TargetPath @SourcePaths
}

# --- 2 & 3. Merge settings.json & keybindings.json ---
Write-Host "`n[2/8] Merging settings.json..." -ForegroundColor Yellow
$settingsSources = @(Join-Path $configDir 'settings.latex.json')
if ($IncludeIdePreferences) {
    $settingsSources += (Join-Path $configDir 'settings.ide-preferences.json')
}

foreach ($ide in $ideTargets) {
    if (-not (Test-Path $ide.UserDir) -and $Target -eq 'Both') {
        Write-Host "  [SKIP] $($ide.Name) not detected at $($ide.UserDir)" -ForegroundColor DarkGray
        continue
    }
    $settingsFile = Join-Path $ide.UserDir 'settings.json'
    if ($DryRun) {
        Write-Host "  [DRY-RUN] Would merge settings -> $settingsFile"
    } else {
        if (Test-Path $settingsFile) {
            Copy-Item -LiteralPath $settingsFile -Destination "$settingsFile.bak.$stamp" -Force
        }
        Invoke-JsonMerge -TargetPath $settingsFile -SourcePaths $settingsSources -Mode 'settings'
        Write-Host "  [OK] Updated $settingsFile (backup saved if existed)" -ForegroundColor Green
    }
}

Write-Host "`n[3/8] Installing conflict-free LaTeX-Mode keybindings..." -ForegroundColor Yellow
foreach ($ide in $ideTargets) {
    if (-not (Test-Path $ide.UserDir) -and $Target -eq 'Both') { continue }
    $kbFile = Join-Path $ide.UserDir 'keybindings.json'
    $kbSources = @()
    if ($IncludeIdePreferences) {
        $kbSources += (Join-Path $configDir 'keybindings.ide-extras.json')
    }
    # Always append LaTeX-mode bindings LAST so they override global shortcuts inside .tex only!
    $kbSources += (Join-Path $configDir 'keybindings.latex.json')

    if ($DryRun) {
        Write-Host "  [DRY-RUN] Would append keybindings -> $kbFile"
    } else {
        if (Test-Path $kbFile) {
            Copy-Item -LiteralPath $kbFile -Destination "$kbFile.bak.$stamp" -Force
        }
        Invoke-JsonMerge -TargetPath $kbFile -SourcePaths $kbSources -Mode 'keybindings'
        Write-Host "  [OK] Updated $kbFile" -ForegroundColor Green
    }
}

# --- 4. Sync Snippets (22 templates + 12 inline triggers) ---
Write-Host "`n[4/8] Syncing 22 templates + 12 math snippets (sync-snippets.py)..." -ForegroundColor Yellow
$syncScript = Join-Path $PSScriptRoot 'sync-snippets.py'
$syncTarget = switch ($Target) { 'VSCode' { 'vscode' }; 'Antigravity' { 'antigravity' }; default { 'both' } }
if ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: python `"$syncScript`" --target $syncTarget"
} else {
    python $syncScript --target $syncTarget
}

# --- 5. Install Bundled Middle-Earth Fonts ---
Write-Host "`n[5/8] Installing bundled custom fonts..." -ForegroundColor Yellow
if ($SkipFonts) {
    Write-Host "  [SKIP] -SkipFonts specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/install-fonts.ps1"
} else {
    & (Join-Path $PSScriptRoot 'install-fonts.ps1')
}

# --- 6. Patch LaTeX Workshop PDF.js Viewer with 6 GPU Themes + 2x HiDPI + Themed Scrollbars ---
Write-Host "`n[6/8] Patching LaTeX Workshop PDF.js viewer (doq-themes)..." -ForegroundColor Yellow
if ($SkipPdfThemes) {
    Write-Host "  [SKIP] -SkipPdfThemes specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/pdf-themes/install-pdf-themes.ps1"
} else {
    & (Join-Path $PSScriptRoot 'pdf-themes\install-pdf-themes.ps1')
}

# --- 7. Install Smart Math Helper Local Extension & Language Config Patch ---
Write-Host "`n[7/8] Installing Smart Math Helper (`$ / `$`$ auto-close & Greek) extension..." -ForegroundColor Yellow
if ($SkipDollarAutoClose) {
    Write-Host "  [SKIP] -SkipDollarAutoClose specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/latex-dollar-autoclose/install-dollar-autoclose.ps1"
} else {
    & (Join-Path $PSScriptRoot 'latex-dollar-autoclose\install-dollar-autoclose.ps1')
}

# --- 8. Patch LaTeX Workshop Math Preview for $$...$$ Display Math ---
Write-Host "`n[8/8] Patching LaTeX Workshop Math Preview for `$`$...`$`$ blocks..." -ForegroundColor Yellow
if ($SkipMathPreviewPatch) {
    Write-Host "  [SKIP] -SkipMathPreviewPatch specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: python scripts/patch-math-preview.py"
} else {
    python (Join-Path $PSScriptRoot 'patch-math-preview.py')
}

Write-Host "`n=== Done! ===" -ForegroundColor Cyan
Write-Host "Next steps:"
Write-Host "  1. Ensure the LaTeX Workshop extension (james-yu.latex-workshop) is installed."
Write-Host "  2. Reload VS Code / Antigravity IDE (Ctrl+Shift+P -> Developer: Reload Window)."
Write-Host "  3. Press Ctrl+Alt+N from anywhere to test your 22-template launcher!"
