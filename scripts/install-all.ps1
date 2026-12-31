<#
.SYNOPSIS
  One-command Windows installer for the LaTeX in VS Code & Antigravity IDE workflow.

.DESCRIPTION
  Safely installs and syncs:
    1. MiKTeX auto-install setting ([MPM]AutoInstall=1)
    2. LaTeX Workshop settings (merged cleanly into settings.json with backup)
    3. Conflict-free LaTeX-Mode keybindings (appended at bottom of keybindings.json with backup)
    4. Interactive author personalization (config/user.local.json) + all 22 templates & 12 inline snippets (via scripts/sync-snippets.py)
    5. Bundled Middle-Earth fonts (via scripts/install-fonts.ps1)
    6. Live 6-theme GPU PDF.js viewer patch + Okular UX + Wacom ink overlay (via scripts/pdf-themes/install-pdf-themes.ps1)
    7. LaTeX Smart Math Helper local extension ($/$$ auto-close, 36 Greek, 19 math wrappers, F11 compact sync, ink server)
    8. LaTeX Workshop $$...$$ Math Preview & macro filter patch (via scripts/patch-math-preview.py)
    9. Fast GPU canvas reload mask patch for instant PDF refresh (via scripts/patch-fast-viewer.py)

.PARAMETER Target
  Which IDE(s) to configure: Both (default), VSCode, or Antigravity.

.PARAMETER IncludeIdePreferences
  Also merge the optional editor theme/UX preferences (Better Selenized Light,
  Catppuccin Macchiato, zoom, italic keywords, AI completion policy) and general shortcuts.

.PARAMETER SkipUserPrompt
  Skip the interactive first-run prompt for config/user.local.json (keeps generic placeholders).

.PARAMETER SkipFonts
  Skip installing the bundled Tolkien/Middle-Earth fonts.

.PARAMETER SkipPdfThemes
  Skip patching LaTeX Workshop's built-in PDF.js viewer.

.PARAMETER SkipDollarAutoClose
  Skip installing the local Smart Math Helper ($/$$ auto-close & Greek) extension and language-configuration patch.

.PARAMETER SkipMathPreviewPatch
  Skip patching LaTeX Workshop's find.js for $$...$$ Math Preview support.

.PARAMETER SkipFastViewerPatch
  Skip patching LaTeX Workshop's refresh.js GPU canvas reload mask.

.PARAMETER DryRun
  Print what would be changed without modifying any files.
#>

param(
    [ValidateSet('Both', 'VSCode', 'Antigravity')]
    [string]$Target = 'Both',
    [switch]$IncludeIdePreferences,
    [switch]$SkipUserPrompt,
    [switch]$SkipFonts,
    [switch]$SkipPdfThemes,
    [switch]$SkipDollarAutoClose,
    [switch]$SkipMathPreviewPatch,
    [switch]$SkipFastViewerPatch,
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
Write-Host "[1/9] Checking local TeX & script toolchain..." -ForegroundColor Yellow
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
Write-Host "`n[2/9] Merging settings.json..." -ForegroundColor Yellow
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

Write-Host "`n[3/9] Installing conflict-free LaTeX-Mode keybindings..." -ForegroundColor Yellow
foreach ($ide in $ideTargets) {
    if (-not (Test-Path $ide.UserDir) -and $Target -eq 'Both') { continue }
    $kbFile = Join-Path $ide.UserDir 'keybindings.json'
    $kbSources = @()
    if ($IncludeIdePreferences) {
        $kbSources += (Join-Path $configDir 'keybindings.ide-extras.json')
    }
    # Always append LaTeX-mode bindings LAST so they override global shortcuts inside .tex only!
    $kbSources += (Join-Path $configDir 'keybindings.latex.json')
    if ($ide.Key -eq 'vscode') {
        $vscLatexKb = Join-Path $configDir 'keybindings.vscode-latex.json'
        if (Test-Path $vscLatexKb) { $kbSources += $vscLatexKb }
    }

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

# Deploy global VS Code inline-chat LaTeX dictation instructions (applyTo: "**/*.tex")
$instSrc = Join-Path $configDir 'latex-dictation.instructions.md'
if (Test-Path $instSrc) {
    $vscPromptsDir = Join-Path (Join-Path $env:APPDATA 'Code\User') 'prompts'
    $instDest = Join-Path $vscPromptsDir 'latex-dictation.instructions.md'
    if ($Target -in @('Both', 'VSCode')) {
        if ($DryRun) {
            Write-Host "  [DRY-RUN] Would install global inline-chat instructions -> $instDest"
        } else {
            New-Item -ItemType Directory -Force -Path $vscPromptsDir | Out-Null
            Copy-Item -LiteralPath $instSrc -Destination $instDest -Force
            Write-Host "  [OK] Installed global LaTeX inline-chat instructions -> $instDest" -ForegroundColor Green
        }
    }
}

# --- 4. Personalize Author Metadata & Sync Snippets (22 templates + 12 inline triggers) ---
Write-Host "`n[4/9] Personalizing & syncing 22 templates + 12 math snippets (sync-snippets.py)..." -ForegroundColor Yellow
$localUserCfg = Join-Path $configDir 'user.local.json'
if (Test-Path $localUserCfg) {
    Write-Host "  [OK] Using existing personal profile -> $localUserCfg" -ForegroundColor Green
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would prompt once to create $localUserCfg (gitignored)"
} elseif (-not $SkipUserPrompt) {
    $exampleCfg = Get-Content -LiteralPath (Join-Path $configDir 'user.example.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    Write-Host "  First-time setup: enter your name once to auto-fill all 22 template snippets (saved to gitignored config/user.local.json)." -ForegroundColor Cyan
    $inEn    = Read-Host "  English author name [default: $($exampleCfg.authorEn)]"
    $inHe    = Read-Host "  Hebrew author name  [press Enter to keep placeholder]"
    $inEmail = Read-Host "  Email for footers   [default: $($exampleCfg.email)]"
    $profileObj = [ordered]@{
        authorEn = if ([string]::IsNullOrWhiteSpace($inEn))    { $exampleCfg.authorEn } else { $inEn.Trim() }
        authorHe = if ([string]::IsNullOrWhiteSpace($inHe))    { $exampleCfg.authorHe } else { $inHe.Trim() }
        email    = if ([string]::IsNullOrWhiteSpace($inEmail)) { $exampleCfg.email }    else { $inEmail.Trim() }
    }
    $profileJson = ($profileObj | ConvertTo-Json -Depth 2) + "`n"
    [System.IO.File]::WriteAllText($localUserCfg, $profileJson, (New-Object System.Text.UTF8Encoding $false))
    Write-Host "  [OK] Saved local personalization -> $localUserCfg" -ForegroundColor Green
}

$syncScript = Join-Path $PSScriptRoot 'sync-snippets.py'
$syncTarget = switch ($Target) { 'VSCode' { 'vscode' }; 'Antigravity' { 'antigravity' }; default { 'both' } }
if ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: python `"$syncScript`" --target $syncTarget"
} else {
    python $syncScript --target $syncTarget
}

# --- 5. Install Bundled Middle-Earth Fonts ---
Write-Host "`n[5/9] Installing bundled custom fonts..." -ForegroundColor Yellow
if ($SkipFonts) {
    Write-Host "  [SKIP] -SkipFonts specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/install-fonts.ps1"
} else {
    & (Join-Path $PSScriptRoot 'install-fonts.ps1')
}

# --- 6. Patch LaTeX Workshop PDF.js Viewer with 6 GPU Themes + Okular UX + Wacom Ink ---
Write-Host "`n[6/9] Patching LaTeX Workshop PDF.js viewer (doq-themes + doq-ink)..." -ForegroundColor Yellow
if ($SkipPdfThemes) {
    Write-Host "  [SKIP] -SkipPdfThemes specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/pdf-themes/install-pdf-themes.ps1"
} else {
    & (Join-Path $PSScriptRoot 'pdf-themes\install-pdf-themes.ps1')
}

# --- 7. Install Smart Math Helper Local Extension & Language Config Patch ---
Write-Host "`n[7/9] Installing Smart Math Helper (`$ / `$`$ auto-close, Greek, F11 sync & ink server)..." -ForegroundColor Yellow
if ($SkipDollarAutoClose) {
    Write-Host "  [SKIP] -SkipDollarAutoClose specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: scripts/latex-dollar-autoclose/install-dollar-autoclose.ps1"
} else {
    & (Join-Path $PSScriptRoot 'latex-dollar-autoclose\install-dollar-autoclose.ps1')
}

# --- 8. Patch LaTeX Workshop Math Preview for $$...$$ Display Math ---
Write-Host "`n[8/9] Patching LaTeX Workshop Math Preview for `$`$...`$`$ blocks..." -ForegroundColor Yellow
if ($SkipMathPreviewPatch) {
    Write-Host "  [SKIP] -SkipMathPreviewPatch specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: python scripts/patch-math-preview.py"
} else {
    python (Join-Path $PSScriptRoot 'patch-math-preview.py')
}

# --- 9. Patch LaTeX Workshop Fast GPU Reload Mask ---
Write-Host "`n[9/9] Patching LaTeX Workshop fast GPU PDF reload mask..." -ForegroundColor Yellow
if ($SkipFastViewerPatch) {
    Write-Host "  [SKIP] -SkipFastViewerPatch specified." -ForegroundColor DarkGray
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] Would run: python scripts/patch-fast-viewer.py"
} else {
    python (Join-Path $PSScriptRoot 'patch-fast-viewer.py')
}

Write-Host "`n=== Done! ===" -ForegroundColor Cyan
Write-Host "Next steps:"
Write-Host "  1. Ensure the LaTeX Workshop extension (james-yu.latex-workshop) is installed."
Write-Host "  2. Reload VS Code / Antigravity IDE (Ctrl+Shift+P -> Developer: Reload Window)."
Write-Host "  3. Press Ctrl+Alt+N from anywhere to test your 22-template launcher!"
