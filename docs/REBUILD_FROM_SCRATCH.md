# Complete From-Scratch Rebuild Guide

This document is the **complete, zero-ambiguity engineering specification** for rebuilding this entire LaTeX environment — toolchain, packages, custom fonts, editor extensions, IDE themes & preferences, custom build recipes, conflict-free keybindings, Smart Math Helper v1.5.2 (`$`/`$$` auto-close, `Tab`-out / `Shift+Tab`-in delimiter nav, 36 Greek, 56 math/set/relation/diff-geo/blackboard-bold wrappers, 21 inline snippets, `F11` Full-Screen Compact sync & shared loopback ink service), `$$...$$` Math Preview patch, all 27 anonymized bilingual templates, and the Okular-parity 64-page GPU-baked PDF.js viewer with pooled GPU `<canvas>` ink & lossless shared `.xopp` sync — on a brand-new machine from scratch.

> **Two ways to use this guide:**
> - **Automated (Windows, ~5 minutes):** Install MiKTeX + Strawberry Perl + Python + LaTeX Workshop, then run `scripts/install-all.ps1` (add `-IncludeIdePreferences` to also apply editor themes, zoom, italic keywords, and general shortcuts).
> - **100% Manual (any OS, full control):** Follow Layers 1–7 step by step below; every file path, CLI command, JSON key, font, package, and CSS/JS mechanism is documented explicitly.

---

## Architecture Overview (The 7-Layer Stack)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Layer 7: Okular-Parity 6-Theme GPU-Baked PDF.js Viewer + 64-Page Cache & Ink │
│          One-shot canvas blend baking + pooled GPU <canvas> ink + pdf-lib    │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 6: 27 Generic Bilingual Templates + 21 Inline Snippets (templates/)    │
│          user.local.json -> sync-snippets.py -> catalog + latex.json         │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 5: Conflict-Free Keybindings + Smart Math Helper v1.5.2 + $$ Preview   │
│          editorLangId==latex + $/$$ + 36 Greek + 56 wrappers + F11/Esc sync  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 4: Editor Settings, Custom Tools & Recipes (config/settings.*.json)    │
│          onSave (100 ms), fast single-pass default, per-file %!LW switching  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 3: Editors, Extensions & Light/Dark Theme Pairing                      │
│          VS Code & Antigravity IDE + LaTeX Workshop + Selenized / Catppuccin │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 2: Typography & Fonts (System + Windows User Fonts + fc-cache)         │
│          David, Arial, Segoe UI, Georgia, LM Roman, AMS Euler, Tolkien TTFs  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Layer 1: Local TeX Distribution & Build Helpers                              │
│          MiKTeX (pdflatex, xelatex, latexmk, AutoInstall=1) + Perl + Python  │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Layer 1 — Local TeX Distribution & Toolchain

### 1.1 Install Core Binaries (Windows)

Run in PowerShell (or download installers directly):

```powershell
# 1. MiKTeX (provides pdflatex, xelatex, latexmk, bibtex, mpm, initexmf, fc-cache)
winget install MiKTeX.MiKTeX

# 2. Strawberry Perl (REQUIRED on Windows for latexmk multi-pass builds)
winget install StrawberryPerl.StrawberryPerl

# 3. Python 3.10+ (used by scripts/sync-snippets.py and install-all.ps1)
winget install Python.Python.3.12
```

> **macOS / Linux equivalent:**
> - **macOS:** `brew install --cask mactex-no-gui` (Perl & `latexmk` are bundled; Python 3 via `brew install python`).
> - **Ubuntu / Debian:** `sudo apt install texlive-full latexmk python3` (or `texlive-xetex texlive-lang-other texlive-science texlive-pictures texlive-latex-extra latexmk`).

### 1.2 Configure MiKTeX Updates & Silent On-the-Fly Package Installation

1. **Restart your terminal and IDE completely** so new `PATH` entries take effect.
2. Open **MiKTeX Console** → **Updates** → **Check for updates** → **Update now** (do this once on a fresh install).
3. Enable silent automatic package installation so missing `.sty` files install automatically on first compile without popping modal dialogs:
   ```powershell
   initexmf --set-config-value "[MPM]AutoInstall=1"
   ```
   Verify it returns `1`:
   ```powershell
   initexmf --show-config-value=[MPM]AutoInstall
   ```

### 1.3 Complete Manifest of Required LaTeX Packages (All 23 Packages)

Every package used across all 27 templates (`article` & `beamer` classes) is tracked in [`config/miktex-packages.txt`](../config/miktex-packages.txt):

| Package | Role Across Templates |
| :--- | :--- |
| `amsmath` | Core math environments (`align*`, `pmatrix`, `vmatrix`, `\text{}`, `\numberwithin`) |
| `amssymb` | Blackboard bold (`\mathbb{R}`), `\blacksquare`, `\square`, logic/set symbols |
| `amsthm` | Theorem environments used by `Algorithms` lecture notes templates |
| `mathtools` | Extended `amsmath` (`\coloneqq`, `\DeclarePairedDelimiter`, clean alignment tools) |
| `array` | Custom column specs in exam cover tables and structured tabular layouts |
| `booktabs` | Publication-grade horizontal rules (`\toprule`, `\midrule`, `\bottomrule`) |
| `enumitem` | Custom list labels (`label=(\alph*)`, `\AddEnumerateCounter{\hebletter}` for א–ת) |
| `eulervm` | Calligraphic **AMS Euler** math font used by `Homework(English)-MiddleEarth` |
| `fancyhdr` | Custom running headers, footers, page numbers, and rule lines |
| `fontenc` | `T1` font encoding for `pdfLaTeX` templates |
| `inputenc` | `utf8` source encoding for `pdfLaTeX` templates |
| `lmodern` | Crisp Latin Modern vector fonts for `pdfLaTeX` templates |
| `newpxmath` | Optional TeX Gyre Pagella math font toggle in `LectureNotes(English)-Algorithms` |
| `fontspec` | Native system/OpenType/TrueType font loading for `XeLaTeX` templates |
| `geometry` | Exact A4 portrait/landscape margins and header heights |
| `multicol` | 3-column balanced/unbalanced layouts (`multicols*`) for Formula Sheets |
| `pgfplots` | 2D vector-field plots & 3D surface graphs in `Modern` & `Algorithms` templates |
| `polyglossia` | Native Hebrew RTL + bidirectional English (`\textenglish{...}`) under `XeLaTeX` |
| `tcolorbox` | Rounded callout boxes, `keybox`, and framed theorem cards |
| `tikz` | Custom floating-tab cards (`FloatingCards`, `Boxes`, `3Col`), `algobox` pseudocode, exam grids, Middle-Earth borders |
| `tikz-cd` | Commutative diagrams in `Summary` & `Homework-Classic` (EN & HE) |
| `titlesec` | Clean section heading styling in `Algorithms` lecture notes templates |
| `xcolor` | Exact hex color palettes (`\definecolor{...}{HTML}{...}`) |

To pre-install all 23 packages up front (optional when `AutoInstall=1` is active):
```powershell
Get-Content config\miktex-packages.txt | Where-Object { $_ -and $_ -notmatch '^#' } | ForEach-Object { mpm --install=$_ }
```

### 1.4 Verify Layer 1

```powershell
foreach ($cmd in @('pdflatex', 'xelatex', 'latexmk', 'perl', 'python')) {
    Get-Command $cmd | Select-Object Name, Source
}
```
All 5 commands must resolve to valid executables.

---

## Layer 2 — Fonts & Typography

### 2.1 System & TeX Fonts Used Across Templates

| Font Family | Used By | Source | macOS / Linux Substitute |
| :--- | :--- | :--- | :--- |
| `Latin Modern Roman` | All `pdfLaTeX` templates + Hebrew English fallback | Bundled with MiKTeX (`lmodern`) | Bundled with TeX Live |
| `David` | Hebrew `Boxes`, `Classic` LN/Exam, `Summary`, `3Col` | Built into Windows (`C:\Windows\Fonts\david.ttf`) | `David CLM` (Culmus package) |
| `Arial` | Hebrew sans-serif fallback | Built into Windows | `Liberation Sans` / `Heebo` |
| `Segoe UI` | `Homework/LectureNotes/Exam` — `Modern` (EN & HE) | Built into Windows | `Inter` / `Noto Sans` |
| `Georgia` | `LectureNotes(English)-Modern` body text | Built into Windows | `Noto Serif` / `DejaVu Serif` |
| `AMS Euler` (`eulervm`) | `Homework(English)-MiddleEarth` math | MiKTeX package `eulervm` | TeX Live `eulervm` |

### 2.2 Bundled Custom Fonts (`fonts/` — Required for Middle-Earth Template)

The repository bundles 11 font files in [`fonts/`](../fonts/):
- **Aniron** (`anirm___.ttf` Regular, `anirb___.ttf` Bold) — main prose & bold headings
- **Elvish Ring NFI** (`elvish ring nfi.ttf`, `elvish ring nfi.otf`) — italic / `\emph` text
- **Angerthas of Moria** (`ANGERTH.TTF`, family name `Angerthas`) — 60 auto-cycling unique QED runes at the end of every `solution`
- **Cirth Erebor** (`Erebor.ttf`, `Erebor1.ttf`, `Erebor2.ttf`, `Erebcap*.ttf`) — optional extra dwarvish runes

#### Automated Install (Windows — No Admin Rights Required)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-fonts.ps1
```
What `install-fonts.ps1` does:
1. Copies every `.ttf` / `.otf` from `fonts/` into `%LOCALAPPDATA%\Microsoft\Windows\Fonts`.
2. Registers each file under `HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts`.
3. Runs `fc-cache -f` so XeLaTeX (`fontspec`) immediately resolves `Aniron`, `Elvish Ring NFI`, and `Angerthas` by family name with **zero hardcoded user paths**.

#### Manual Verification
```powershell
fc-list : family style | Select-String -Pattern "Aniron|Elvish|Angerthas"
```
Expected output includes `Aniron:style=Regular`, `Aniron:style=Bold`, `Elvish Ring NFI`, and `Angerthas`.

---

## Layer 3 — Editors, Extensions & Light/Dark Theme Pairing

This workflow runs identically in **VS Code** and **Antigravity IDE** (both can stay synced in parallel).

### 3.1 Required Extensions

| Extension ID | Type | Purpose | Install Method |
| :--- | :--- | :--- | :--- |
| `james-yu.latex-workshop` | Marketplace | Compilation engine, recipes, auto-build, PDF.js viewer, bidirectional SyncTeX, env wrapping, aux cleanup | `code --install-extension james-yu.latex-workshop` |
| `paz-local.latex-dollar-autoclose` | Bundled local (`scripts/latex-dollar-autoclose/`, v1.5.2) | **LaTeX Smart Math Helper:** `$`/`$$` auto-close, `Tab`/`Shift+Tab` delimiter nav, 36 Greek, 56 math/set/relation/integral wrappers, `F11` Full-Screen Compact sync & shared loopback WebSocket `.xopp` ink service | Run `scripts\latex-dollar-autoclose\install-dollar-autoclose.ps1` |

### 3.2 Recommended Editor Theme Extensions (Auto-Synced with PDF Viewer!)

| Mode | Extension ID | Theme Name in `settings.json` | Auto-Paired PDF Theme |
| :--- | :--- | :--- | :--- |
| **Light Mode** | `ginfuru.ginfuru-better-solarized-dark-theme` | `Better Selenized Light` | **Nord Light** (`#ECEFF4` / `#3B4252`) |
| **Dark Mode** | `catppuccin.catppuccin-vsc` | `Catppuccin Macchiato` | **Nord Dark** (`#2E3440` / `#D8DEE9`) |

Install both in VS Code:
```powershell
code --install-extension ginfuru.ginfuru-better-solarized-dark-theme
code --install-extension catppuccin.catppuccin-vsc
```

> **How Light/Dark sync works:** When you press **`Ctrl+Alt+T`** (`workbench.action.toggleLightDarkThemes`), your editor flips between `Better Selenized Light` and `Catppuccin Macchiato`, and `doq-themes.js` detects the change from LaTeX Workshop's `config.json` within ~1.2 seconds and switches the PDF viewer between **Nord Light** and **Nord Dark** automatically!

---

## Layer 4 — Complete `settings.json` Configuration

### 4.1 User Settings File Locations

| Editor | Windows | macOS | Linux |
| :--- | :--- | :--- | :--- |
| **VS Code** | `%APPDATA%\Code\User\settings.json` | `~/Library/Application Support/Code/User/settings.json` | `~/.config/Code/User/settings.json` |
| **Antigravity IDE** | `%APPDATA%\Antigravity IDE\User\settings.json` | `~/Library/Application Support/Antigravity IDE/User/settings.json` | `~/.config/Antigravity IDE/User/settings.json` |

### 4.2 Core LaTeX Workshop Settings (`config/settings.latex.json`)

Every key in [`config/settings.latex.json`](../config/settings.latex.json) is intentional:

```json
{
  "latex-workshop.latex.autoBuild.run": "onSave",
  "latex-workshop.latex.autoBuild.interval": 300,
  "latex-workshop.synctex.afterBuild.enabled": true,
  "latex-workshop.synctex.indicator": "none",
  "latex-workshop.view.pdf.reload.transition": "none",

  "latex-workshop.view.pdf.color.light.pageColorsBackground": "",
  "latex-workshop.view.pdf.color.light.pageColorsForeground": "",
  "latex-workshop.view.pdf.color.light.backgroundColor": "#2E3440",
  "latex-workshop.view.pdf.color.light.pageBorderColor": "#B8C2D1",

  "latex-workshop.view.pdf.color.dark.pageColorsBackground": "",
  "latex-workshop.view.pdf.color.dark.pageColorsForeground": "",
  "latex-workshop.view.pdf.color.dark.backgroundColor": "#242933",
  "latex-workshop.view.pdf.color.dark.pageBorderColor": "#4C566A",

  "[latex]": {
    "editor.tabSize": 2,
    "editor.insertSpaces": true,
    "editor.wordWrap": "on",
    "editor.inlineSuggest.enabled": true,
    "editor.autoClosingOvertype": "always"
  },

  "latex-workshop.latex.tools": [
    {
      "name": "pdflatex",
      "command": "pdflatex",
      "args": ["-synctex=1", "-interaction=nonstopmode", "-file-line-error", "%DOC%"]
    },
    {
      "name": "xelatex",
      "command": "xelatex",
      "args": ["-synctex=1", "-interaction=nonstopmode", "-file-line-error", "%DOC%"]
    },
    {
      "name": "latexmk",
      "command": "latexmk",
      "args": ["-synctex=1", "-interaction=nonstopmode", "-file-line-error", "-pdf", "-outdir=%OUTDIR%", "%DOC%"]
    },
    {
      "name": "xelatexmk",
      "command": "latexmk",
      "args": ["-synctex=1", "-interaction=nonstopmode", "-file-line-error", "-xelatex", "-outdir=%OUTDIR%", "%DOC%"]
    },
    {
      "name": "bibtex",
      "command": "bibtex",
      "args": ["%DOCFILE%"]
    }
  ],

  "latex-workshop.latex.recipes": [
    { "name": "pdflatex (fast)", "tools": ["pdflatex"] },
    { "name": "xelatex (fast)", "tools": ["xelatex"] },
    { "name": "latexmk", "tools": ["latexmk"] },
    { "name": "latexmk (xelatex)", "tools": ["xelatexmk"] },
    { "name": "pdflatex -> bibtex -> pdflatex * 2", "tools": ["pdflatex", "bibtex", "pdflatex", "pdflatex"] }
  ]
}
```

#### Why Each Setting Is Configured This Way
- **`autoBuild.interval: 300`**: Snappy 0.3-second debounce so rapid `Ctrl+S` saves feel instantaneous.
- **`synctex.afterBuild.enabled: true` + `synctex.indicator: "none"`**: Auto-scrolls the PDF to your active line after every save without flashing an intrusive red rectangle.
- **`view.pdf.reload.transition: "none"`**: Eliminates fade-flash artifacts when rebuilding.
- **`pageColorsBackground: ""` and `pageColorsForeground: ""` (CRITICAL!)**: Must be empty strings! PDF.js's built-in `forcePageColors` forces everything to flat monochrome and destroys gray cards, parchment tints, violet headers, and 3D `pgfplots` colors. Leaving them empty lets PDF.js render full native color while Layer 7's GPU SVG `<feColorMatrix>` remaps white/black cleanly.
- **`[latex]` `"editor.autoClosingOvertype": "always"`**: Works together with `paz-local.latex-dollar-autoclose` and the `latex-language-configuration.json` patch so typing `$` at `$x^2|$` or `$$` at `$$x^2|$$` cleanly steps past the closing delimiter(s) instead of doubling them.
- **5 Recipes & Per-File Engine Switching**:
  - Recipe #1 (`pdflatex (fast)`) is the **default** when no `%!LW recipe=` magic comment is present — single-pass builds finish in < 1 second!
  - Homework/Exam/Summary/FormulaSheet templates in Hebrew or modern XeLaTeX start with `%!LW recipe=xelatex (fast)` for fast single-pass XeLaTeX.
  - All 7 Lecture Notes templates (which contain `\tableofcontents` and cross-references) start with `%!LW recipe=latexmk` (English `pdfLaTeX`) or `%!LW recipe=latexmk (xelatex)` (Hebrew / Modern `XeLaTeX`) so multi-pass TOC resolution happens automatically.

### 4.3 Optional Editor UX, Theme & AI Preferences (`config/settings.ide-preferences.json`)

If you want the exact full editor look-and-feel (or pass `-IncludeIdePreferences` to `install-all.ps1`):

```json
{
  "workbench.colorTheme": "Better Selenized Light",
  "workbench.preferredLightColorTheme": "Better Selenized Light",
  "workbench.preferredDarkColorTheme": "Catppuccin Macchiato",
  "workbench.sideBar.location": "right",
  "window.zoomLevel": 0.125,
  "editor.mouseWheelZoom": true,
  "terminal.integrated.mouseWheelZoom": true,
  "diffEditor.codeLens": true,
  "security.workspace.trust.untrustedFiles": "open",
  "terminal.integrated.defaultProfile.windows": "Command Prompt",
  "terminal.integrated.fontSize": 17,
  "editor.tokenColorCustomizations": {
    "textMateRules": [
      {
        "scope": [
          "keyword.control",
          "keyword.operator.logical",
          "storage.type.function",
          "storage.type.class"
        ],
        "settings": { "fontStyle": "italic" }
      }
    ]
  },
  "github.copilot.enable": {
    "*": false, "latex": false, "plaintext": false,
    "markdown": false, "scminput": false, "python": false
  },
  "github.copilot.nextEditSuggestions.enabled": true,
  "github.copilot.nextEditSuggestions.eagerness": "low",
  "geminicodeassist.inlineSuggestions.enableAuto": false
}
```

> **Why disable automatic AI ghost-text in LaTeX?** LLMs excel at LaTeX *formatting* but hallucinate mathematical *reasoning*. Keeping auto-completions off prevents distracting wrong proof steps mid-thought; invoke AI deliberately with **`Ctrl+I`** only for syntax conversion or formatting rough drafts.

---

## Layer 5 — Conflict-Free "LaTeX Mode" Keybindings

### 5.1 The Bottom-of-File Isolation Rule

VS Code and Antigravity IDE evaluate `keybindings.json` **from bottom to top** (the last matching entry wins). By placing every LaTeX binding at the **very bottom** of `keybindings.json` gated by:

```text
"when": "editorTextFocus && editorLangId == latex"
```

every LaTeX shortcut overrides conflicting global bindings **only while typing inside a `.tex` file**, while Python, Java, Markdown, and global UI shortcuts remain 100% untouched.

### 5.2 Complete `keybindings.json` Blocks

See [`config/keybindings.latex.json`](../config/keybindings.latex.json) (core LaTeX) and [`config/keybindings.ide-extras.json`](../config/keybindings.ide-extras.json) (general UX + Antigravity IDE `Ctrl+I` chat bindings), or read the full breakdown with conflict table in [`docs/KEYBINDINGS_AND_SNIPPETS.md`](KEYBINDINGS_AND_SNIPPETS.md).

### 5.3 LaTeX Smart Math Helper (`scripts/latex-dollar-autoclose/`, v1.5.2)

This bundled local extension (`paz-local.latex-dollar-autoclose`, activating cleanly via `onStartupFinished` + `onLanguage:latex`) combines four productivity features into one lightweight package:

1. **Smart `$` and `$$` Auto-Closing:**
   - **LaTeX Workshop language configuration patch** (`syntax/latex-language-configuration.json` in both VS Code and Antigravity IDE): adds `["\\$", ""]` (escaped `\$` never auto-closes), `["$", "$"]` to `autoClosingPairs` & `surroundingPairs`, and `$` to `autoCloseBefore`.
   - **`settings.json` (`[latex]` scope):** `"editor.autoClosingOvertype": "always"` so typing `$` or `$$` steps over closing delimiter(s) cleanly.
   - **Extension logic:** `$` → `$|$`; immediate 2nd `$` at `$|$` → `$$|$$`; `Backspace` at `$$|$$` → `$|$`.
2. **36 Context-Aware Greek Letter Shortcuts** (`alp`, `bet`, `gamm`, `del`, `eps`, `veps`, `thet`, `phi`→`\varphi`, `vphi`→`\phi`, `Gamm`, `Thet`, …):
   - Uses a dedicated LaTeX math-context scanner (`isInMathModeFromText`) tracking `$...$`, `$$...$$`, `\(...\)`, `\[...\]`, 25 math environments (`equation`, `align*`, `cases`, `pmatrix`, …), `%` comments, escaped chars, and nested `\text{...}`/`\textenglish{...}`/`\texthebrew{...}` boxes.
   - **Outside math mode:** auto-wraps in dollar signs (`lam` + `Tab` → `$\lambda$`).
   - **Inside math mode:** inserts the bare LaTeX command (`lam` + `Tab` → `\lambda`), never producing duplicate `$`s.
3. **56 Context-Aware Math, Set, Relation, Integral, Differential Geometry & Blackboard-Bold Wrappers:**
   - Full table in [`docs/KEYBINDINGS_AND_SNIPPETS.md`](KEYBINDINGS_AND_SNIPPETS.md) — includes `dot`, `ddot`, `prime`, `pprime`, `bar`, `tilde`, `mfr`, `pard`, `lid`, `nab`, `dcov`, `abs`, `abss`, `norm`, `nnorm`, `inn`, `times`, `comp`, `RR`/`NN`/`FF`/`PP`/`EE`, `min`/`Min`/`max`/`Max`, `int`/`Int`, `<=`/`>=`/`prec`/`succ`/`preceq`/`succeq`, `set`/`member`/`!member`/`sub`/`subeq`/`Emb`/`deg`, and `union`/`cap`/`sunion`/`scap`/`punion` (+ uppercase indexed forms).
   - All 56 auto-wrap in `$...$` outside math mode and stay bare inside math mode.
4. **Full-Screen + Compact Mode (`F11` / `Esc`) & Shared Loopback `.xopp` Ink Service (`ink-server.js`):**
   - `F11` toggles both Windows Full Screen (hiding taskbar & title bar via `window.customTitleBarVisibility: "windowed"`) and Compact Mode simultaneously. `Esc` leaves it from every part of the window except the terminal (two presses in chat panels).
   - Single loopback-only WebSocket service (`127.0.0.1:41937`, automatic ~1 s window takeover) serving all windows of both editors with lossless `xopp-codec.js` AST merging on the `PDF Reader` layer of shared `<doc>.xopp`, plus clean white `<doc>_annotated.pdf` export via local `pdf-lib` (skipped when Zournal++-only elements exist so Zournal++ exports are never overwritten). Only programs and pages of this computer may connect.

#### Automated Install & Maintenance
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\latex-dollar-autoclose\install-dollar-autoclose.ps1
```
*(Or double-click `scripts/latex-dollar-autoclose/install-dollar-autoclose.bat`. Dynamically reads the version from `package.json`, cleans older versions, and backs up `latex-language-configuration.json.dollar.bak`. Re-run after any LaTeX Workshop extension update and reload the window.)*

### 5.4 Live `$$...$$` Math Preview Patch (`scripts/patch-math-preview.py`)

By default, LaTeX Workshop's Math Preview panel/hover recognizes `\[...\]` and `$...$` but ignores `$$...$$` display math blocks. [`scripts/patch-math-preview.py`](../scripts/patch-math-preview.py) safely patches `out/src/parse/find.js` in both VS Code and Antigravity IDE:
- Injects `findDoubleDollarMath(document, position)` into `findMath(...)`, respecting `latex-workshop.hover.preview.maxLines` and skipping comments/escaped `\$`.
- Creates a one-time backup (`find.js.orig.bak`), verifies valid JS syntax via `node -c` (rolling back automatically on error), and is completely idempotent.
- Run manually anytime (especially after a LaTeX Workshop update):
  ```powershell
  python scripts\patch-math-preview.py
  ```

---

## Layer 6 — All 27 Templates, 21 Snippets & Automated Sync Pipeline

### 6.1 How `scripts/sync-snippets.py` Works

Editing raw JSON strings for 27 multi-hundred-line LaTeX templates by hand is error-prone because VS Code's TextMate snippet parser treats `\` and `$` as special characters (`\\` becomes `\`, `$1` becomes a tabstop, and `$x$` gets corrupted!).

[`scripts/sync-snippets.py`](../scripts/sync-snippets.py) solves this cleanly:
1. Reads all **27 standalone `.tex` files** from [`templates/`](../templates/) as the single source of truth.
2. Optionally personalizes author/email strings using `config/user.local.json` (gitignored; copy from [`config/user.example.json`](../config/user.example.json)) or CLI flags (`--author-en`, `--author-he`, `--email`).
3. Writes `templates-catalog.json` (all 27 categorized templates) into the installed `paz-local.latex-dollar-autoclose-*` extension folders so `Ctrl+Alt+N` stays strictly separated from in-document snippets.
4. Writes ONLY the **21 inline math/structure tab-trigger snippets** (`qbox`, `aln`, `frac`, `pmat`, `vmat`, `env`, `thm`, `def`, `cor`, `claim`, `prop`, `prf`, `question`, `solution`, `wlog`, `Wlog`, `Gold`, `elf`, `gelf`, `underline`, `term`) into `User/snippets/latex.json` for both **VS Code** and **Antigravity IDE** across Windows, macOS, and Linux.

#### Usage Examples
```powershell
# Default: sync to both VS Code and Antigravity IDE
python scripts\sync-snippets.py

# Personalize with your own name & email once via CLI
python scripts\sync-snippets.py --author-en "Ada Lovelace" --author-he "עדה לאבלייס" --email "ada@uni.edu"

# Sync only VS Code
python scripts\sync-snippets.py --target vscode
```

Or create `config/user.local.json` (automatically ignored by Git):
```json
{
  "authorEn": "Your Name",
  "authorHe": "השם שלך",
  "email": "your.email@university.edu"
}
```
and every future run of `python scripts/sync-snippets.py` will automatically apply your identity!

### 6.2 Complete 27-Template Technical Matrix

| # | Template (`Ctrl+Alt+N` Name) | Recipe (`%!LW recipe=`) | Primary Fonts | Key Visual & Structural Features |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `Homework(English)-FloatingCards` | `pdflatex (fast)` | Latin Modern | Floating-tab darker gray `question` + white `questionwhite` / `notebox` TikZ cards, clickable TOC, `(a)(b)(c)` indexing, `[1.1]` eqs |
| 2 | `Homework(English)-Classic` | *(default: `pdflatex (fast)`)* | Latin Modern | Clean unboxed Problem + bold-slanted `Solution.`, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, `\colmat`, slanted remarks |
| 3 | `Homework(English)-Modern` | `xelatex (fast)` | `Segoe UI` | Sans-serif headers, rule dividers, `TikZ`/`pgfplots` graph support |
| 4 | `Homework(English)-MiddleEarth` | `xelatex (fast)` | `Aniron`, `Elvish Ring NFI`, `Angerthas`, `eulervm` | Parchment cards, rune-gold `\gold{}`, AMS Euler math, 60 auto-cycling Angerthas QED runes |
| 5 | `Homework(Hebrew)-FloatingCards` | `xelatex (fast)` | `David`, `Arial`, `LM Roman` | Hebrew RTL floating-tab cards, clickable TOC, `\hebletter` (א–ת) enumerator, `[1.1]` eqs |
| 6 | `Homework(Hebrew)-Classic` | `xelatex (fast)` | `David` (`AutoFakeSlant=0.18`), `Arial`, `LM Roman` | Clean unboxed RTL `שאלה` + bold-slanted `פתרון.`, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, `\colmat`, `\hebletter` |
| 7 | `Homework(Hebrew)-Modern` | `xelatex (fast)` | `Segoe UI` | Modern Hebrew RTL sans-serif + dividers + `TikZ`/`pgfplots` graphs |
| 8 | `LectureNotes(English)-Algorithms` | `xelatex (fast)` | `Segoe UI`, `TeX Gyre Pagella` math toggle | Built-in TikZ `algobox` pseudocode boxes, graphs, trees, complexity plots & theorems |
| 9 | `LectureNotes(English)-Boxes` | `latexmk` | Latin Modern | Double-rule title, TOC, violet/gray `tcolorbox` callouts |
| 10 | `LectureNotes(English)-Classic` | `latexmk` | Latin Modern | Classic unboxed academic title page, TOC, upright bodies, `\term{}`, symmetric `notebox` |
| 11 | `LectureNotes(English)-Modern` | `latexmk (xelatex)` | `Segoe UI`, `Georgia` | Bold sans headings, Georgia prose, 3D surface + 2D vector-field `pgfplots` |
| 12 | `LectureNotes(English)-FloatingCards` | `latexmk` | Latin Modern | Floating white title pills on white & gray boxes, `[1.1]` equation tags, header/footer rules |
| 13 | `LectureNotes(Hebrew)-Algorithms` | `xelatex (fast)` | `Segoe UI` | Hebrew RTL sans-serif + LTR TikZ `algobox` pseudocode, graphs & Hebrew theorems |
| 14 | `LectureNotes(Hebrew)-Boxes` | `latexmk (xelatex)` | `David`, `Arial`, `LM Roman` | Hebrew RTL double-rule title, `תוכן העניינים`, violet `keybox` |
| 15 | `LectureNotes(Hebrew)-Modern` | `latexmk (xelatex)` | `Segoe UI`, `David` | Modern RTL lecture notes with 3D surface & 2D vector-field `pgfplots` |
| 16 | `LectureNotes(Hebrew)-Classic` | `latexmk (xelatex)` | `David`, `Arial`, `LM Roman` | Classic unboxed RTL title page, TOC, shared Hebrew counters |
| 17 | `LectureNotes(Hebrew)-FloatingCards` | `xelatex (fast)` | `David`, `Arial`, `LM Roman` | Hebrew RTL floating white title pills on white & gray boxes, `[1.1]` equation tags |
| 18 | `Exam(English)-Modern` | `xelatex (fast)` | `Segoe UI` | Dotted ID/Seat boxes, golden banner, rules, graph-grid answer area |
| 19 | `Exam(English)-Classic` | *(default: `pdflatex (fast)`)* | Latin Modern | Classic cover table, exam rules, double-ruled framed answer boxes |
| 20 | `Exam(Hebrew)-Modern` | `xelatex (fast)` | `Segoe UI` | RTL dotted `מס׳ ת.ז.` / `מס׳ נבחן/ת` boxes, banner, graph-grid answer area |
| 21 | `Exam(Hebrew)-Classic` | `xelatex (fast)` | `David`, `Arial`, `LM Roman` | RTL `David` cover table, `בהצלחה!!!`, double-ruled answer boxes |
| 22 | `Summary(English)` | *(default: `pdflatex (fast)`)* | Latin Modern | Per-section theorem/def/prop/example/remark list, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox` framing, slanted remarks |
| 23 | `Summary(Hebrew)` | `xelatex (fast)` | `David` (`AutoFakeSlant=0.18`), `Arial`, `LM Roman` | Dense RTL theorem/def/prop/example/remark list, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, fake-slanted `David` remarks |
| 24 | `FormulaSheet(English)-3Col` | *(default: `pdflatex (fast)`)* | Latin Modern | A4 landscape 3-col (`multicols*`) checkerboard Gray/White floating-header cards |
| 25 | `FormulaSheet(Hebrew)-3Col` | `xelatex (fast)` | `David`, `Arial`, `LM Roman` | RTL A4 landscape 3-col checkerboard Gray/White floating-header cards |
| 26 | `Slides(English)` | `pdflatex (fast)` | Latin Modern Sans | Clean 16:9 Beamer slides, navy/teal/amber bars, `questionbox`, `watchout` |
| 27 | `Slides(Hebrew)` | `xelatex (fast)` | `Segoe UI` | Hebrew RTL 16:9 Beamer slides, navy/teal/amber bars, `questionbox`, `watchout` |

### 6.3 Critical Hebrew RTL Rules (When Editing Hebrew Templates)
1. **Load `polyglossia` LAST** in the preamble — strictly after `amsmath`, `tcolorbox`, `tikz`, `geometry`, `fancyhdr`, and (if enabled) `hyperref`, because `polyglossia` loads `bidi`, which patches other packages.
2. **Wrap inline English/acronyms in `\textenglish{...}`** (e.g., `\textenglish{CLT}`, `\textenglish{PDF}`) inside Hebrew sentences so punctuation and word order never invert.
3. **Never remove line 1 (`%!LW recipe=...`)** on Hebrew or `fontspec` templates — that magic comment is what tells LaTeX Workshop to use `XeLaTeX` instead of `pdfLaTeX`.

---

## Layer 7 — Okular-Parity 6-Theme GPU-Baked PDF.js Viewer, 64-Page Cache & Wacom Ink

All viewer customization files live in [`scripts/pdf-themes/`](../scripts/pdf-themes/) and [`scripts/patch-fast-viewer.py`](../scripts/patch-fast-viewer.py):
- `doq-themes.css` + `doq-themes.js` — one-shot GPU-baked 6-theme engine, Okular kinetic drag (105% sensitivity), zero-delay `Space`-hold Hand pan, 1%-precision cursor zoom, seamless scrolling, and dynamic shrinkable Pages sidebar
- `doq-ink.css` + `doq-ink.js` — pooled GPU `<canvas>` Wacom/mouse vector ink overlay (`getCoalescedEvents()`, 3-size Highlighter, dashed-circle Eraser, adaptive dark/light ink, autosave to `_annotated.pdf`)
- `patch-fast-viewer.py` — patches `refresh.js` (instant GPU `<canvas>` reload mask) and `viewer.mjs` (64-page RAM cache `DEFAULT_CACHE_SIZE = 64`)
- `install-pdf-themes.ps1` + `install-pdf-themes.bat`

### 7.1 How Zero-Cost One-Shot GPU Theme Baking Works

Instead of PDF.js's destructive monochrome `forcePageColors` or expensive per-frame SVG filters on full-size pages, `doq-themes.js` bakes the exact affine color mapping **once** when each page finishes rendering (`pagerendered`, ~0.2 ms via 2–3 native GPU 2D canvas blend `fillRect` passes — **0.00 ms filter overhead** while dragging, scrolling, zooming, or drawing!):

$$\begin{bmatrix} R' \\ G' \\ B' \end{bmatrix} = \begin{bmatrix} b_R - f_R & 0 & 0 \\ 0 & b_G - f_G & 0 \\ 0 & 0 & b_B - f_B \end{bmatrix} \begin{bmatrix} R \\ G \\ B \end{bmatrix} + \begin{bmatrix} f_R \\ f_G \\ f_B \end{bmatrix}$$

where $(b_R, b_G, b_B)$ is the target background RGB in $[0,1]$ and $(f_R, f_G, f_B)$ is the target ink RGB in $[0,1]$:
- **Light themes** (`Nord Light`, `Firefox Sepia`): `multiply(bg - fg)` → `lighter(fg)`.
- **Dark themes** (`Nord Dark`, `Darker Obsidian`, `Pure B&W Inverted`): `difference(#FFF)` → `multiply(fg - bg)` → `lighter(bg)`.
- Every gray card, parchment fill, violet banner, and 3D plot gradient stays 100% intact with **zero alteration to the base `.pdf` file on disk**. Lightweight SVG `<feColorMatrix>` filters stay only on tiny sidebar thumbnails.

### 7.2 Exact 6-Theme Color Palette

| Theme ID | Display Label | Paper (`bg`) | Ink (`fg`) | Viewer Surround | Page Border | Auto-Selected When |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `original` | Original White | Native (`none`) | Native (`none`) | `#2A2A2E` | `#CCCCCC` | Manual |
| `nord-light` | Nord Light | `#ECEFF4` | `#3B4252` | `#2E3440` | `#B8C2D1` | **IDE Light Mode** |
| `firefox-sepia` | Firefox Sepia | `#F4ECD8` | `#5B4636` | `#2B2620` | `#CBBFA4` | Manual |
| `nord-dark` | Nord Dark | `#2E3440` | `#D8DEE9` | `#242933` | `#4C566A` | **IDE Dark Mode** |
| `midnight-dark` | Darker (Obsidian) | `#181A1F` | `#D0D5DF` | `#111317` | `#2D323C` | Manual |
| `inverted-bw` | Pure B&W Inverted | `#000000` | `#FFFFFF` | `#000000` | `#2A2A2A` | Manual |

### 7.3 Extra Viewer Engineering Details
- **Theme-Matched Scrollbars (`doq-themes.css`):** Custom `--doq-sb-track`, `--doq-sb-thumb`, and `--doq-sb-thumb-hover` CSS variables match every single one of the 6 PDF themes across `#viewerContainer`, `#sidebarContent`, `#thumbnailView`, `#outlineView`, and `#thumbnailsView` (10 px rounded thumbs, hidden arrow buttons, zero bright white scrollbar tracks or corners in dark themes).
- **2×–3× HiDPI Retina Supersampling:** Patches `pdfjsLib.OutputScale.pixelRatio` to `Math.min(3, Math.max(2, window.devicePixelRatio || 1))` before page 1 renders, making math glyphs razor-sharp even on 1080p monitors.
- **Zero White-Flash Reload:** Applies the active SVG filter to `.pdfViewer .page .canvasWrapper`, `.thumbnailImage`, **and** LaTeX Workshop's reload snapshot overlay (`.page-loading-mask img`).
- **Live IDE Light/Dark Auto-Sync:** Polls LaTeX Workshop's local `config.json` endpoint (`cfg.codeColorTheme`) on focus, visibility change, and every 1.2 s so pressing `Ctrl+Alt+T` flips both the editor and the PDF immediately without reloading.
- **Hover-Open Popover:** Hovering (or clicking) the page-theme icon in the top-right PDF toolbar opens all 6 circular swatches with an invisible 10 px hover-bridge (`#doqThemePopover::before`) and 180 ms close delay.

### 7.4 Installing & Re-Applying After Extension Updates

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pdf-themes\install-pdf-themes.ps1
```
*(Or double-click `scripts/pdf-themes/install-pdf-themes.bat`.)*

What it does:
1. Locates every `james-yu.latex-workshop*` folder under `%USERPROFILE%\.vscode\extensions` and `%USERPROFILE%\.antigravity-ide\extensions`.
2. Copies `doq-themes.css` and `doq-themes.js` into `viewer/`.
3. Backs up `viewer/viewer.html` to `viewer/viewer.html.doq.bak` (first run only).
4. Injects (or updates in place) the `<!-- doq-themes start --> ... <!-- doq-themes end -->` `<link>` and `<script type="module">` tags right before `</head>`.

> **Maintenance:** Whenever VS Code or Antigravity IDE updates the LaTeX Workshop extension to a new version directory, simply re-run `install-pdf-themes.bat` and reload the window (`Ctrl+Shift+P` → `Developer: Reload Window`).

---

## 10-Point Verification Checklist

After rebuilding on a fresh machine, run all 10 checks:

1. **Global Template Launcher:** From a non-`.tex` tab, press **`Ctrl+Alt+N`**. Confirm the categorized QuickPick shows exactly **27** templates with zero duplicates.
2. **Fast English Compile:** Choose `Homework(English)-Boxes`, press **`Ctrl+S`**, save as `test_en.tex`, and confirm `pdflatex (fast)` builds in ~1 second.
3. **Live Preview & HiDPI:** Press **`Ctrl+Alt+V`**. Confirm the split PDF renders razor-sharp with the hover-open theme button in the top-right toolbar.
4. **6 PDF Themes & IDE Sync:** Hover the toolbar icon and cycle all 6 themes. Then press **`Ctrl+Alt+T`** and confirm the PDF auto-switches between **Nord Light** and **Nord Dark**.
5. **Bidirectional SyncTeX:** Press **`Alt+Enter`** in `.tex` (PDF scrolls to line without red flash), then **`Alt+Click`** in the PDF (cursor jumps back to `.tex`).
6. **Hebrew RTL Auto-Switching:** Press **`Ctrl+Alt+N`** → `Homework(Hebrew)-Boxes` → save as `test_he.tex` → confirm `xelatex (fast)` compiles crisp RTL `David` typography automatically.
7. **Multi-Pass Lecture Notes TOC:** Press **`Ctrl+Alt+N`** → `LectureNotes(English)-FloatingCards` → save → confirm `latexmk` resolves the Table of Contents automatically.
8. **Middle-Earth Custom Fonts:** Press **`Ctrl+Alt+N`** → `Homework(English)-MiddleEarth` → save → confirm Aniron prose, Elvish italics, AMS Euler math, and Angerthas runes render cleanly.
9. **Shortcut Isolation, Smart Math Helper & `$$...$$` Preview:** Inside `.tex`, verify `Ctrl+Shift+M`, `Ctrl+Alt+A`, `Ctrl+E`, `aln`/`def`/`prop`+`Tab`, and `Ctrl+Alt+C`. Type `$` → `$|$`, `$` → `$$|$$`, `Backspace` → `$|$`. Test `lam`+`Tab` outside math (`$\lambda$`) vs. inside math (`\lambda`), and `dot`+`Tab` (`$\dot{}$` vs. `\dot{}`). Put cursor inside `$$x^2$$` and confirm Math Preview renders it. Switch to `README.md` and confirm `Ctrl+Alt+A` still toggles the sidebar.
10. **PDF Export Cleanliness:** Open any compiled `.pdf` in an external viewer (Edge/Chrome/Adobe) and confirm the file on disk is pure crisp black-on-white regardless of your active IDE PDF reading theme.

---

## Troubleshooting Matrix

| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| `latexmk: The script engine could not be found` | Strawberry Perl not installed or editor not restarted after install | Install Strawberry Perl, **fully quit & reopen** VS Code / Antigravity IDE, verify `perl -v`. |
| `Font "Aniron" cannot be found` in Middle-Earth template | Custom fonts not installed or fontconfig cache stale | Run `scripts\install-fonts.ps1` (which installs fonts + runs `fc-cache -f`). |
| PDF viewer theme button disappeared | LaTeX Workshop auto-updated to a new extension folder | Double-click `scripts\pdf-themes\install-pdf-themes.bat` and reload window. |
| Typing `$` stopped auto-closing to `$|$` / `$$|$$` | LaTeX Workshop updated and overwrote `syntax/latex-language-configuration.json` | Double-click `scripts\latex-dollar-autoclose\install-dollar-autoclose.bat` and reload window. |
| `$$...$$` blocks don't appear in Math Preview panel | LaTeX Workshop updated and overwrote `out/src/parse/find.js` | Run `python scripts\patch-math-preview.py` and reload window. |
| Box fills or 3D `pgfplots` look flat/monochrome in PDF | `pageColorsBackground` / `pageColorsForeground` is non-empty in `settings.json` | Set both light & dark `pageColorsBackground` and `pageColorsForeground` to `""` (empty string) and reload. |
| Hebrew punctuation or parentheses appear backwards | Unwrapped English word inside Hebrew prose, or `polyglossia` loaded too early | Wrap English words in `\textenglish{...}` and ensure `\usepackage{polyglossia}` is the **last** package in the preamble. |
| `Ctrl+Alt+N` shows duplicate template names | Old manual entries left in `snippets/latex.json` | Run `python scripts\sync-snippets.py` to regenerate a clean, zero-duplicate `latex.json`. |
| `Ctrl+Alt+A` toggles sidebar inside `.tex` instead of `\left\|...\right\|` | LaTeX keybindings placed above global bindings in `keybindings.json` | Move the LaTeX block to the **very bottom** of `keybindings.json` (or re-run `scripts\install-all.ps1`). |
| Missing `.sty` file error on first compile | MiKTeX auto-install disabled or package DB outdated | Run `initexmf --set-config-value "[MPM]AutoInstall=1"` and update MiKTeX Console once. |

---

## Maintaining & Updating This Repository Over Time

Whenever you tweak a template, add a new style, or adjust preferences:

1. **Edit the source of truth** in `templates/*.tex`, `config/*.json`, or `scripts/pdf-themes/*`.
2. **Re-sync snippets** to both IDEs (and run the bit-for-bit verification check):
   ```powershell
   python scripts\sync-snippets.py
   ```
3. **Recompile the matching preview `.pdf`** inside `templates/` (if you changed a template's visual design) and clean aux files (`Ctrl+Alt+C`).
4. **Commit and push** to GitHub:
   ```powershell
   git status
   git add -A
   git commit -m "Describe your template or workflow update"
   git push
   ```
