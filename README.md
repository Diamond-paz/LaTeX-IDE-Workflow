<div align="center">
  <img src="docs/assets/zournalpp-logo.png" alt="Zournal++ & LaTeX IDE Workflow Logo" width="116" height="116" />
  <h1>LaTeX-IDE-Workflow &amp; Zournal++</h1>
  <p><strong>A complete, bilingual (English + Hebrew RTL) mathematical LaTeX environment for VS Code &amp; Antigravity IDE paired with Zournal++ for stylus PDF annotation, dynamic themes, and live <code>.xopp</code> sync.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/OS-Windows%20(macOS%2FLinux%20manual)-0078D4?style=flat-square" alt="OS: Windows" />
    <img src="https://img.shields.io/badge/IDE-VS%20Code%20%26%20Antigravity%20IDE-6E56CF?style=flat-square" alt="IDE: VS Code & Antigravity IDE" />
    <img src="https://img.shields.io/badge/Templates-27%20(EN%20%2B%20HE%20RTL)-2E8555?style=flat-square" alt="27 Templates" />
    <img src="https://img.shields.io/badge/Primary%20Annotator-Zournal%2B%2B%20(Recommended)-2ea043?style=flat-square" alt="Primary Annotator: Zournal++" />
    <img src="https://img.shields.io/badge/License-MIT%20(Zournal%2B%2B%3A%20GPL--2.0%2B)-gray?style=flat-square" alt="License: MIT" />
  </p>

  <p>
    <a href="#visual-showcase">Visual Showcase</a> •
    <a href="#quick-start-windows--5-minutes">Quick Start</a> •
    <a href="#choosing-the-right-pdf-tool">Comparison</a> •
    <a href="docs/WORKFLOW_TUTORIAL.md"><strong>End-to-End Walkthrough Tutorial</strong></a> •
    <a href="https://diamond-paz.github.io/LaTeX-IDE-Workflow/">Interactive Showcase</a> •
    <a href="#roadmap">Roadmap</a> •
    <a href="#acknowledgements--built-with">Acknowledgements</a>
  </p>
</div>

<p align="center">
  <img src="docs/screenshots/zournal-theme-wave-comparison.jpg" alt="Dynamic PDF Themes: Original White, Dark, Sepia, and Sky Blue" width="100%" />
  <br />
  <em>Write LaTeX in VS Code, preview with 6 GPU themes &amp; SyncTeX, and hand off with one click to <strong>Zournal++</strong> across 20 dynamic themes — always exporting clean white <code>_annotated.pdf</code> files.</em>
</p>

---

> **New here?** Start with the **[End-to-End Walkthrough Tutorial](docs/WORKFLOW_TUTORIAL.md)** to practice the entire workflow from compiling your first template in VS Code to annotating PDFs live across **LaTeX Workshop PDF Reader** and **Zournal++** with clean white `_annotated.pdf` exports.
>
> **More Documentation:**
> - **[Interactive Showcase & Template Browser (GitHub Pages)](https://diamond-paz.github.io/LaTeX-IDE-Workflow/)** — Preview IDE PDF themes live, filter all 27 templates & follow the New-PC Migration Checklist.
> - **[Complete From-Scratch Rebuild Guide](docs/REBUILD_FROM_SCRATCH.md)** — Every binary, TeX package, font, setting, recipe, keybinding, snippet, and PDF.js patch explained step by step.
> - **[Development Handover](docs/DEVELOPMENT_HANDOVER.md)** — Code overview, recent changes with reasons, tests, and open points for further development.
> - **[Keybindings & Snippets Reference](docs/KEYBINDINGS_AND_SNIPPETS.md)** — Every shortcut, `when`-clause, tab trigger, and built-in math macro.
> - **[5-Level LaTeX + Keybindings Mastery Plan](LATEX_MASTERY_PLAN.md)** — Progressive training roadmap with drills, books, and communities.
> - **[Roadmap & Deferred Backlog](TODO.md)** — Deferred Zournal++ items, experimental Zournal PDF Studio backlog, and optional upgrades.

---

## Visual Showcase

### 1. VS Code Side-by-Side LaTeX Editing & Adaptive PDF Reader (`Ctrl+Alt+T`)

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/vscode-adaptive-light.png" alt="VS Code Light Mode with Nord Light PDF Reader" width="100%" />
      <br /><strong>Light Mode</strong> (IDE + Nord Light PDF auto-sync)
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/vscode-adaptive-dark.png" alt="VS Code Dark Mode with Nord Dark PDF Reader" width="100%" />
      <br /><strong>Dark Mode</strong> (IDE + Nord Dark PDF auto-sync)
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/vscode-pdf-reader-topbar.png" alt="LaTeX Workshop PDF Reader Top Bar with Theme Switcher, Pen Markup, and Open in Zournal++ Button" width="92%" />
  <br />
  <em>Enhanced LaTeX Workshop PDF Reader toolbar: page counter, 6 GPU-baked themes (Original White, Nord Light, Firefox Sepia, Nord Dark, Obsidian, Pure B&amp;W Inverted), Stylus Settings in the <code>&gt;&gt;</code> Tools menu, and one-click <strong>Open in Zournal++</strong> handoff (auto-closes the VS Code PDF tab and focuses Zournal++).</em>
</p>

### 2. Companion Zournal++ Workspace, 20 Themes & Adaptive Ink

<p align="center">
  <img src="docs/screenshots/zournal-floating-toolbox.png" alt="Zournal++ Floating Toolbox, Dark Titlebar, Multi-File Tabs, and Sepia PDF Markup" width="100%" />
</p>

<details>
<summary><strong>Explore More Screenshots: 4-Theme Comparison, Drag-and-Drop Theme Menu &amp; Adaptive Ink — Click to Expand</strong></summary>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/zournal-theme-white.png" alt="Original White PDF Theme" width="100%" />
      <br /><strong>Original White</strong>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/zournal-theme-sepia.png" alt="Sepia PDF Theme" width="100%" />
      <br /><strong>Sepia</strong>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/zournal-theme-nord-light.png" alt="Nord Light PDF Theme" width="100%" />
      <br /><strong>Nord Light</strong>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/zournal-theme-dark.png" alt="Dark Mode PDF Theme" width="100%" />
      <br /><strong>Dark Mode (Adaptive Text &amp; Diagrams)</strong>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="34%" align="center">
      <img src="docs/screenshots/zournal-theme-menu.png" alt="Zournal++ Theme Menu with Drag-and-Drop Quick Slots" width="100%" />
      <br /><em>Drag any of the 20 themes onto Quick Slots 1–5; menu stays open for rapid comparison.</em>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/zournal-dynamic-ink-light.png" alt="Adaptive Black Ink on Light Canvas" width="100%" />
      <br /><em>Adaptive Black ink + palette strokes on light paper.</em>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/zournal-dynamic-ink-dark.png" alt="Adaptive White Ink on OLED Dark Canvas" width="100%" />
      <br /><em>Same strokes automatically adapt on dark themes while exports remain clean white.</em>
    </td>
  </tr>
</table>

</details>

### 3. Shared Live `.xopp` + Clean White `_annotated.pdf` Workflow

<p align="center">
  <img src="docs/assets/shared-pdf-workflow.svg" alt="Shared PDF Annotation Workflow between VS Code LaTeX and Zournal++" width="100%" />
</p>

---

## Choosing the Right PDF Tool

This workflow pairs **LaTeX-IDE-Workflow** (in VS Code / Antigravity IDE) with its companion portable desktop app **Zournal++** (fork of Xournal++ `v1.3.8`). Both active tools share the **exact same `<doc>.xopp` + clean white `<doc>_annotated.pdf`** pair and connect via the one-click **Open in Zournal++** toolbar button:

> **Recommendation:** Use **Zournal++** as your **primary, recommended tool** for daily stylus note-taking, heavy PDF annotation, and active ongoing development. Use the enhanced **LaTeX Workshop PDF Reader** right inside VS Code for instant compile previews, bidirectional SyncTeX, quick inline markup, and one-click handoff to Zournal++. **Zournal PDF Studio** is **experimental / deprecated for now**.

| Capability | **Zournal++** *(Companion Desktop App — Primary)* | **LaTeX Workshop PDF Reader** *(This Repo — Stable)* | **Zournal PDF Studio** *(Separate Branch — Experimental)* |
| :--- | :--- | :--- | :--- |
| **Status** | **Primary & Recommended** (active development focus) | **Stable** (built into the VS Code LaTeX loop) | **Experimental / Deprecated for Now** (isolated on `feat/track3-pdf-studio-editor`) |
| **Best For** | Full stylus note-taking, multi-PDF tabs, scratchpad math, deep annotation | Side-by-side live LaTeX editing, bidirectional SyncTeX, fast quick markup + **Open in Zournal++** | Webview prototype of Zournal++ inside VS Code |
| **Engine** | Native C++20 / GTK3 / Cairo / Poppler / QPDF | Patched PDF.js viewer + pooled GPU `<canvas>` ink | Standalone VS Code Custom Editor (`pdfjs-dist` + `pdf-lib`) |
| **Themes** | **20 dynamic themes** (incl. **Sky Blue**) + 6 drag-and-drop quick slots + dynamic `.gpl` palettes | **6 GPU-baked themes** auto-synced with IDE Light/Dark (`Ctrl+Alt+T`) | 19 themes + drag-and-drop quick slots |
| **Stylus & Cursors** | Native WinInk pressure ink, 0 ms Button 1 tap/hold Eraser, immediate Button 2 hold **Select Region** (also while the mouse is on another monitor), `Space`+Button Zoom, three pressure modes per tablet incl. an editable **Bézier Curve**, smooth tablet dial, screen-wide Eyedropper | Native single-image tool cursors, smooth Hand drag, independent Pen/Eraser/Highlighter sizes, yellow Highlighter, **Stylus Settings…** in `>>` Tools menu | Mass-spring canvas ink + reticle cursors |
| **Navigation & Chrome** | Okular kinetic drag + 50% horizontal overscroll, Hold `Space` / Tap `Space` & `Backspace`, Hold `Z` Eyeglass, PDF Grid (`G`), dark Win32 title bars, OS Full View (`Ctrl+Shift+F`), Okular multi-tab close prompt | Okular 105% drag, Hold `Space`, Middle-Drag zoom, 64-page RAM cache, page counter, `F11` Full-Screen Compact Mode (`Esc` leaves it) | Okular kinetic drag, Hold `Space`, GPU zoom, PDF Grid (`G`), `Ctrl+Shift+F` Full View |
| **Saved Files & Live Sync** | `<doc>.xopp` + clean white `<doc>_annotated.pdf` (immediate `.xopp`, debounced QPDF, auto-reload on source `.pdf` LaTeX compile, manual `F5` for external `.xopp` edits) | `<doc>.xopp` + clean white `<doc>_annotated.pdf` (live `.xopp` watcher → zero-flicker canvas overlay push; **Open in Zournal++** closes the PDF tab & focuses Zournal++) | `<doc>.xopp` + `<doc>_annotated.pdf` |
| **SyncTeX** | Bidirectional: **`Alt+Enter`** in the editor shows the line in the open PDF, **`Alt+Click`** jumps back to the `.tex` line | Native bidirectional SyncTeX (`Alt+Enter` / `Alt+Click`) | Not built-in |

---

## Core Highlights

- **One-Key Bilingual Template Launcher (`Ctrl+Alt+N`):** Open an unsaved `.tex` tab from anywhere with a categorized **27-template picker** (English `pdfLaTeX`/`XeLaTeX` + Hebrew RTL `XeLaTeX` + `polyglossia`). Hit `Ctrl+S` to save and auto-compile via per-file `%!LW recipe=...` magic comments.
- **Smart Math Helper (`paz-local.latex-dollar-autoclose` v1.5.2) + Live `$$...$$` Preview:** Automatic `$` → `$|$` and `$$` → `$$|$$` delimiters with parity safety, `Tab`-out / `Shift+Tab`-in delimiter navigation, symmetric `Backspace`, **36 context-aware Greek shortcuts** (`lam` → `$\lambda$` in prose vs. `\lambda` in math), **56 math / set / relation / integral / differential-geometry / blackboard-bold wrappers**, **21 inline snippets**, `F11` Full-Screen + Compact Mode sync (and reliable `Esc` exit), and live `$$...$$` Math Preview.
- **Enhanced LaTeX Workshop PDF Reader + Lossless Live `.xopp` Sync:** One-shot GPU-baked **6-theme** switcher auto-synced with IDE Light/Dark (`Ctrl+Alt+T`), 64-page RAM cache, true **HiDPI** `devicePixelRatio` ink canvases with **per-segment variable-width** rendering from `.xopp` pressure arrays, Okular-tuned kinetic drag, zero-delay `Space` hold-to-pan, stable Pen/Highlighter/Eraser reticles, independent persisted brush sizes, **adaptive black** default Pen, **yellow** default Highlighter, capture-phase context-menu blocking on the PDF viewport, zero-overhead **Stylus Settings…** modal inside the `>>` Tools menu, **Open in Zournal++** button (flushes strokes, spawns/focuses Zournal++, and closes the matching VS Code PDF tab cleanly), strict `pageno`-based page mapping (ignoring inserted non-PDF pages without shifting), and lossless `<layer name="PDF Reader">` merging into shared `<doc>.xopp` + clean white `<doc>_annotated.pdf`.
- **Conflict-Free "LaTeX Mode" Shortcuts:** Every LaTeX keybinding is gated by `editorTextFocus && editorLangId == latex`, keeping Python, C++, Markdown, and global shortcuts untouched.
- **Companion Portable Zournal++ Workflow:** Pair VS Code with **Zournal++** for multi-file tabs, 20 dynamic themes, white graph paper, screen-wide multi-monitor eyedropper, PDF graph grid overlay (`G`), pure-black Windows title bars, embedded LaTeX dialogs (`675 × 415`), and shared `.xopp` + `_annotated.pdf` files.

---

## Quick Start (Windows — 5 Minutes)

### 1. Install Prerequisites
```powershell
winget install MiKTeX.MiKTeX
winget install StrawberryPerl.StrawberryPerl
winget install Python.Python.3.12
```
Restart your terminal/IDE, update MiKTeX Console once, and install **LaTeX Workshop**:
```powershell
code --install-extension james-yu.latex-workshop
# Optional IDE themes paired with Nord Light / Nord Dark PDF themes:
code --install-extension ginfuru.ginfuru-better-solarized-dark-theme
code --install-extension catppuccin.catppuccin-vsc
```

### 2. Clone & Run the One-Command Installer
```powershell
git clone https://github.com/Diamond-paz/LaTeX-IDE-Workflow.git
cd LaTeX-IDE-Workflow

# Optional dry-run preview:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1 -DryRun

# Install settings, keybindings, 27 templates, 21 snippets, fonts, PDF Reader themes/ink & Smart Math Helper v1.5.2:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1

# Add -IncludeIdePreferences to also apply paired IDE themes & editor UX defaults
```
*(Existing `settings.json` and `keybindings.json` are backed up automatically with timestamps before merging.)*

### 3. Automatic Author Personalization (Privacy-Safe)
Templates ship with generic placeholders (`Your Name` / `השם שלך`). On first run, `install-all.ps1` prompts once and saves your details locally to gitignored `config/user.local.json` (see [`config/user.example.json`](config/user.example.json)). Re-run `python scripts\sync-snippets.py` anytime you update it, then run **`Developer: Reload Window`** and press **`Ctrl+Alt+N`**!

### 4. Launch & Connect Companion Zournal++ (Recommended for Stylus Note-Taking)
From your cloned **Zournal++** folder (default branch **`feat/zournal-workflow`** — isolated portable build, never touches stock Xournal++):
```powershell
git clone -b feat/zournal-workflow https://github.com/Diamond-paz/ZournalPP.git
cd ZournalPP

# Copy your portable build/ and (optionally) portable-profile/ folder from your old PC, then launch:
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch-zournal.ps1

# Optional one-time HKCU registration (icon, Open with, and auto-discovery for "Open in Zournal++"):
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows-setup\register-zournalpp.ps1
```
*(You can also point VS Code explicitly to any portable path via setting `pazLatex.zournalExecutablePath`. For the full New-PC Migration Checklist, see the **[Interactive Showcase](https://diamond-paz.github.io/LaTeX-IDE-Workflow/#migration)**.)*

---

## Essential Hotkeys

### VS Code / Antigravity IDE (`LaTeX-IDE-Workflow`)
| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| **`Ctrl+Alt+N`** | Global | Categorized **27-template picker** (`Ctrl+S` prompts Save As) |
| **`Ctrl+Alt+T`** | Global | Toggle IDE Light/Dark (auto-switches PDF **Nord Light ↔ Nord Dark**) |
| **`Ctrl+S`** / **`Ctrl+Enter`** | `.tex` only | Save & auto-compile / Manual build |
| **`Ctrl+Alt+V`** | `.tex` only | Open / focus split **LaTeX Workshop PDF Reader** |
| **`Alt+Enter`** / **`Alt+Click`** | `.tex` / PDF | Forward & Inverse SyncTeX in the open viewers: PDF Reader, Zournal++ or both. The target line is outlined |
| **`Ctrl+Alt+C`** | `.tex` only | Clean aux clutter (`.aux`, `.log`, `.fls`, …) |
| **`Ctrl+E`** / **`Ctrl+Shift+M`** / **`Ctrl+Alt+A`** | `.tex` only | Wrap in `\begin{...}`, inline `$ ... $`, or `\left\| ... \right\|` |
| **`P`** / **`L`** / **`E`** / **`H`** / **`T`** | PDF Reader | Pen (adaptive black) / Highlighter (yellow) / Eraser / Hand / Cycle 6 GPU Themes |
| **`X`** / **`C`** / **`B`** | PDF Reader | Pages sidebar / Next color / Next brush size |
| **Hold `Space`** / **Middle-Drag** / **`Space` + Stylus Btn** | PDF Reader | Zero-delay Hand pan / Smooth continuous zoom |
| **`F5`** | PDF Reader | Force reload `.xopp` annotations (also live-syncs automatically via file watcher) |
| **`F11`** / **`Esc`** | Editor, PDF Reader | Full screen + Compact Mode / Leave it, from every part of the window except the terminal (an open menu, suggestion or search closes first) |
| **`>>` → Stylus Settings…** | PDF Reader | Open Stylus & Hotkeys profile modal (live readout listeners attach only while open) |

### Companion Zournal++ (Primary Annotator)
| Shortcut | Action |
| :--- | :--- |
| **`P`** / **`L`** / **`E`** / **`H`** / **`S`** | Pen (exits Draw Shape → freehand) / Highlighter (yellow) · Eraser (tap/hold) · Hand · Selection tool ↔ previous tool, the same as a tap on Stylus Button 2 |
| **Hold `Space`** / **Tap `Space`** / **`Backspace`** | Temporary kinetic Hand pan / Scroll forward slightly / Scroll backward slightly |
| **Hold `Z`** / **Middle-Drag** / **`Space` + Stylus Btn** | Temporary Eyeglass Zoom / Continuous drag-to-zoom |
| **`T`** / **`G`** / **`W`** / **`F5`** | Cycle 6 quick themes / Toggle 5 mm PDF grid / Fit Width ↔ Page / Reload external `.xopp` |
| **`B`** / **`C`** / **`1`–`4`** / **`X`** | Next brush size, the same ones as on the left sidebar (highlighter: 2.5, 3 and 3.5 mm) / Next ink color / Black, red, blue, yellow, shown as split circles: the color itself and how the theme shows it / Pages sidebar |
| **`F11`** / **`Ctrl+Shift+F`** / **`Esc`** | Full screen (sidebar stays as it is) / Full View with the page only / Leave either |
| **`Ctrl+Shift+X`** | Insert LaTeX dialog (`675 × 415`) |
| **`Ctrl+T`** / **`Ctrl+W`** / **`Ctrl+Shift+T`** / **`Ctrl+Tab`** | New white graph tab / Close tab / Reopen closed tab / Next tab |

Full reference: **[docs/KEYBINDINGS_AND_SNIPPETS.md](docs/KEYBINDINGS_AND_SNIPPETS.md)**.

---

## Template Catalog (`Ctrl+Alt+N` — 27 Bilingual Templates + Previews)

<details open>
<summary><strong>Browse All 27 Templates (Homework, Lecture Notes, Slides, Exams, Summaries &amp; 3-Column Formula Sheets)</strong></summary>

Every template has both `.tex` source and a pre-compiled `.pdf` preview in [`templates/`](templates/):

#### Homework (7)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Homework(English)-Boxes`** | `pdfLaTeX` | Floating-tab gray `question` + white `questionwhite` / `notebox` cards | [`.tex`](templates/Homework(English)-Boxes.tex) · [`.pdf`](templates/Homework(English)-Boxes.pdf) |
| **`Homework(English)-Classic`** | `pdfLaTeX` | Clean unboxed Problem + bold-slanted `Solution.`, `tikz-cd`, `\coloneqq`, `\term{}` | [`.tex`](templates/Homework(English)-Classic.tex) · [`.pdf`](templates/Homework(English)-Classic.pdf) |
| **`Homework(English)-Modern`** | `XeLaTeX` | Sans-serif `Segoe UI` + dividers + `TikZ`/`pgfplots` graphs | [`.tex`](templates/Homework(English)-Modern.tex) · [`.pdf`](templates/Homework(English)-Modern.pdf) |
| **`Homework(English)-MiddleEarth`** | `XeLaTeX` | **Aniron** prose, **AMS Euler** math, **Elvish Ring NFI** italics, 60 cycling **Angerthas** QED runes | [`.tex`](templates/Homework(English)-MiddleEarth.tex) · [`.pdf`](templates/Homework(English)-MiddleEarth.pdf) |
| **`Homework(Hebrew)-Boxes`** | `XeLaTeX` | Hebrew RTL `David` + floating-tab cards + `\hebletter` (א–ת) | [`.tex`](templates/Homework(Hebrew)-Boxes.tex) · [`.pdf`](templates/Homework(Hebrew)-Boxes.pdf) |
| **`Homework(Hebrew)-Classic`** | `XeLaTeX` | Hebrew RTL unboxed `David` `שאלה` + bold-slanted `פתרון.`, `tikz-cd`, `\coloneqq` | [`.tex`](templates/Homework(Hebrew)-Classic.tex) · [`.pdf`](templates/Homework(Hebrew)-Classic.pdf) |
| **`Homework(Hebrew)-Modern`** | `XeLaTeX` | Hebrew RTL `Segoe UI` + dividers + `TikZ`/`pgfplots` graphs | [`.tex`](templates/Homework(Hebrew)-Modern.tex) · [`.pdf`](templates/Homework(Hebrew)-Modern.pdf) |

#### Lecture Notes (10)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`LectureNotes(English)-Algorithms`** | `XeLaTeX` | `Segoe UI` + Pagella math toggle, TikZ `algobox` pseudocode, graphs & theorems | [`.tex`](templates/LectureNotes(English)-Algorithms.tex) · [`.pdf`](templates/LectureNotes(English)-Algorithms.pdf) |
| **`LectureNotes(English)-Boxes`** | `latexmk` | Double-rule title + TOC + violet/gray callout boxes | [`.tex`](templates/LectureNotes(English)-Boxes.tex) · [`.pdf`](templates/LectureNotes(English)-Boxes.pdf) |
| **`LectureNotes(English)-Classic`** | `latexmk` | Classic unboxed notes (Title Page, TOC, upright bodies, `\term{}`, `notebox`) | [`.tex`](templates/LectureNotes(English)-Classic.tex) · [`.pdf`](templates/LectureNotes(English)-Classic.pdf) |
| **`LectureNotes(English)-Modern`** | `latexmk (xelatex)` | Bold sans headings, `Georgia` body, 3D surface + 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(English)-Modern.tex) · [`.pdf`](templates/LectureNotes(English)-Modern.pdf) |
| **`LectureNotes(English)-FloatingCards`** | `latexmk` | Floating white title pills on white & gray boxes, `[1.1]` equation tags | [`.tex`](templates/LectureNotes(English)-FloatingCards.tex) · [`.pdf`](templates/LectureNotes(English)-FloatingCards.pdf) |
| **`LectureNotes(Hebrew)-Algorithms`** | `XeLaTeX` | Hebrew RTL `Segoe UI` + LTR TikZ `algobox` pseudocode, graphs & theorems | [`.tex`](templates/LectureNotes(Hebrew)-Algorithms.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Algorithms.pdf) |
| **`LectureNotes(Hebrew)-Boxes`** | `latexmk (xelatex)` | Hebrew RTL double-rule title + `תוכן העניינים` + violet `keybox` | [`.tex`](templates/LectureNotes(Hebrew)-Boxes.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Boxes.pdf) |
| **`LectureNotes(Hebrew)-Modern`** | `latexmk (xelatex)` | Hebrew RTL modern notes with 3D surface & 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(Hebrew)-Modern.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Modern.pdf) |
| **`LectureNotes(Hebrew)-Classic`** | `latexmk (xelatex)` | Hebrew RTL classic unboxed `David`, centered title page, TOC, shared counters | [`.tex`](templates/LectureNotes(Hebrew)-Classic.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Classic.pdf) |
| **`LectureNotes(Hebrew)-FloatingCards`** | `XeLaTeX` | Hebrew RTL `David` + floating white title pills on white & gray boxes, `[1.1]` eqs | [`.tex`](templates/LectureNotes(Hebrew)-FloatingCards.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-FloatingCards.pdf) |

#### Slides (2)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Slides(English)`** | `pdfLaTeX` | Clean 16:9 Beamer slides, navy/teal/amber bars, `questionbox`, `watchout` | [`.tex`](templates/Slides(English).tex) · [`.pdf`](templates/Slides(English).pdf) |
| **`Slides(Hebrew)`** | `XeLaTeX` | Hebrew RTL 16:9 Beamer slides, `Segoe UI`, teal bars, `questionbox`, `watchout` | [`.tex`](templates/Slides(Hebrew).tex) · [`.pdf`](templates/Slides(Hebrew).pdf) |

#### Exams / Tests (4) & Summaries / 3-Column Formula Sheets (4)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Exam(English)-Modern`** | `XeLaTeX` | Dotted ID/Seat boxes, golden banner, rules, graph-grid answer area | [`.tex`](templates/Exam(English)-Modern.tex) · [`.pdf`](templates/Exam(English)-Modern.pdf) |
| **`Exam(English)-Classic`** | `pdfLaTeX` | Classic cover table, rules, double-ruled framed answer boxes | [`.tex`](templates/Exam(English)-Classic.tex) · [`.pdf`](templates/Exam(English)-Classic.pdf) |
| **`Exam(Hebrew)-Modern`** | `XeLaTeX` | Hebrew RTL dotted `מס׳ ת.ז.` / `מס׳ נבחן/ת` boxes, banner, graph-grid | [`.tex`](templates/Exam(Hebrew)-Modern.tex) · [`.pdf`](templates/Exam(Hebrew)-Modern.pdf) |
| **`Exam(Hebrew)-Classic`** | `XeLaTeX` | Hebrew RTL `David` cover table, `בהצלחה!!!`, double-ruled answer boxes | [`.tex`](templates/Exam(Hebrew)-Classic.tex) · [`.pdf`](templates/Exam(Hebrew)-Classic.pdf) |
| **`Summary(English)`** | `pdfLaTeX` | Per-section theorem/def/prop/example/remark summary, `tikz-cd`, `notebox` | [`.tex`](templates/Summary(English).tex) · [`.pdf`](templates/Summary(English).pdf) |
| **`Summary(Hebrew)`** | `XeLaTeX` | Dense Hebrew RTL summary with `tikz-cd`, centered `\coloneqq`, `notebox` | [`.tex`](templates/Summary(Hebrew).tex) · [`.pdf`](templates/Summary(Hebrew).pdf) |
| **`FormulaSheet(English)-3Col`** | `pdfLaTeX` | A4 landscape 3-column checkerboard Gray/White floating-header cards | [`.tex`](templates/FormulaSheet(English)-3Col.tex) · [`.pdf`](templates/FormulaSheet(English)-3Col.pdf) |
| **`FormulaSheet(Hebrew)-3Col`** | `XeLaTeX` | Hebrew RTL A4 landscape 3-column checkerboard floating-header cards | [`.tex`](templates/FormulaSheet(Hebrew)-3Col.tex) · [`.pdf`](templates/FormulaSheet(Hebrew)-3Col.pdf) |

</details>

---

## Roadmap

1. **Primary Focus — Zournal++:** Ongoing stability, stylus polish, and PDF text/region copy directly inside the native **Zournal++** desktop fork.
2. **Native VS Code ↔ Zournal++ Auto-Compile Integration:** Build on the live `.xopp` sync + one-click **Open in Zournal++** button so LaTeX Workshop can optionally open and auto-reload compiled PDFs straight inside **Zournal++** on every compile while preserving annotations.
3. **Zournal PDF Studio (Experimental / Deprecated for Now):** Kept isolated on `feat/track3-pdf-studio-editor`; active engineering focus remains on **Zournal++** and **LaTeX Workshop PDF Reader**.

See [TODO.md](TODO.md) for the full backlog.

---

## Repository Structure

```text
├── config/                     # Portable JSON settings, keybindings, extensions & TeX package manifest
├── docs/                       # Walkthrough tutorial, rebuild guide, keybindings ref, screenshots & GitHub Pages
├── fonts/                      # Bundled Middle-Earth fonts (Aniron, Elvish Ring NFI, Angerthas, Cirth)
├── practice/                   # Hands-on starter exercise (practice/jacobian_exercise/jacobian_exercise.tex)
├── scripts/                    # Installer, fonts, snippet sync, PDF Reader themes/ink, xopp-codec & Smart Math Helper
├── templates/                  # All 27 bilingual .tex templates + 27 pre-compiled preview .pdf files
├── LATEX_MASTERY_PLAN.md       # 5-Level LaTeX + keybindings mastery roadmap
├── TODO.md                     # Roadmap & deferred workflow upgrades
└── README.md                   # You are here
```

---

## Acknowledgements & Built With

This ecosystem is made possible by outstanding open-source software, themes, and maintainers. Thank you to every upstream project credited below:

### Upstream Applications & Core Extensions
| Project | Role | License |
| :--- | :--- | :--- |
| **[LaTeX Workshop](https://github.com/James-Yu/LaTeX-Workshop)** | VS Code LaTeX build recipes, SyncTeX, and base PDF.js preview viewer | MIT |
| **[Xournal++](https://github.com/xournalpp/xournalpp)** (`v1.3.8`) | Upstream C++/GTK3 note-taking base for the companion **Zournal++** fork (descended from [Xournal](https://sourceforge.net/projects/xournal/)) | GPL-2.0-or-later |
| **[KDE Okular](https://invent.kde.org/graphics/okular)** ([okular.kde.org](https://okular.kde.org/)) | Open-source interaction reference for smooth kinetic panning, continuous drag-to-zoom, and multi-tab close prompts | GPL-2.0-or-later |
| **[doq](https://github.com/shivaprsd/doq)** & **[doqment](https://github.com/shivaprsd/doqment)** *(Shiva Prasad)* | Reader-mode PDF color-remapping architecture that inspired `scripts/pdf-themes/doq-themes.js` | MIT |

### Themes & Color Palettes
| Theme / Source | Upstream Link | License / Notes |
| :--- | :--- | :--- |
| **Dracula for Xournal++** | [draculatheme.com/xournalpp](https://draculatheme.com/xournalpp) · [dracula/xournalpp](https://github.com/dracula/xournalpp) | MIT |
| **Catppuccin** *(Latte, Frappé, Macchiato, Mocha & VS Code)* | [catppuccin/catppuccin](https://github.com/catppuccin/catppuccin) · [catppuccin/vscode](https://github.com/catppuccin/vscode) *(Xournal++ integration inspired by [myNicole98/Xournalpp-Catppuccin](https://github.com/myNicole98/Xournalpp-Catppuccin))* | MIT *(palettes authored from official Catppuccin spec)* |
| **Nord** *(Nord Light & Nord Dark)* | [nordtheme/nord](https://github.com/nordtheme/nord) | MIT |
| **Firefox Reader View Sepia** | [Mozilla Firefox](https://www.mozilla.org/firefox/) Reader View sepia color palette | MPL-2.0 |
| **Better Solarized & Selenized** | [ginfuru/vscode-better-solarized](https://github.com/ginfuru/vscode-better-solarized) · [jan-warchol/selenized](https://github.com/jan-warchol/selenized) | MIT |
| **Gruvbox** *(Dark & Light)* | [morhetz/gruvbox](https://github.com/morhetz/gruvbox) | MIT |
| **Tokyo Night** | [enkia/tokyo-night-vscode-theme](https://github.com/enkia/tokyo-night-vscode-theme) · [folke/tokyonight.nvim](https://github.com/folke/tokyonight.nvim) | MIT / Apache-2.0 |
| **Solarized** *(Light & Dark)* | [altercation/solarized](https://github.com/altercation/solarized) | MIT |
| **Everforest** *(Dark)* | [sainnhe/everforest](https://github.com/sainnhe/everforest) | MIT |
| **Rosé Pine** | [rose-pine/rose-pine-theme](https://github.com/rose-pine/rose-pine-theme) | MIT |
| **Sky Blue, Obsidian Dark & Warm Graph Cream** | Custom palettes tuned for this project | MIT / GPL-2.0-or-later |

### Libraries, TeX Ecosystem & Native Build Toolchain
| Library / Tool | Role | License |
| :--- | :--- | :--- |
| **[PDF.js](https://mozilla.github.io/pdf.js/)** ([mozilla/pdf.js](https://github.com/mozilla/pdf.js)) | Web-standards PDF rendering engine powering LaTeX Workshop's viewer and experimental Zournal PDF Studio | Apache-2.0 |
| **[pdf-lib](https://pdf-lib.js.org/)** ([Hopding/pdf-lib](https://github.com/Hopding/pdf-lib)) | Vector stroke embedding for clean white `<doc>_annotated.pdf` exports in Node.js | MIT |
| **[MiKTeX](https://github.com/MiKTeX/miktex)**, **[Strawberry Perl](https://github.com/StrawberryPerl/Perl-Dist-Strawberry)**, **[latexmk](https://ctan.org/pkg/latexmk)** *(John Collins)* | Local `pdfLaTeX` / `XeLaTeX` engines and multi-pass compilation toolchain | MiKTeX / GPL / Artistic |
| **[GTK 3](https://www.gtk.org/)**, **[GLib](https://gitlab.gnome.org/GNOME/glib)**, **[Cairo](https://www.cairographics.org/)**, **[Poppler](https://poppler.freedesktop.org/)**, **[QPDF](https://github.com/qpdf/qpdf)**, **[GtkSourceView 4](https://gitlab.gnome.org/GNOME/gtksourceview)**, **[Fontconfig](https://gitlab.freedesktop.org/fontconfig/fontconfig)** | Native desktop UI, 2D vector ink, RAM-backed PDF rendering, QPDF export, and portable font discovery in **Zournal++** | LGPL-2.1 / MPL-1.1 / GPL-2.0+ / Apache-2.0 / MIT |
| **[CMake](https://gitlab.kitware.com/cmake/cmake)**, **[Ninja](https://github.com/ninja-build/ninja)**, **[MSYS2 UCRT64](https://github.com/msys2)**, **[Win32 DWM API (`dwmapi`)](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/nf-dwmapi-dwmsetwindowattribute)** | Portable Windows build toolchain, pure-black Win32 title bars (`DwmSetWindowAttribute`), and multi-monitor eyedropper in **Zournal++** | BSD-3 / Apache-2.0 / Win32 SDK |

---

## License

- **LaTeX-IDE-Workflow** (this repository) is released under the **[MIT License](LICENSE)**.
- The companion **Zournal++** desktop fork preserves upstream Xournal++ licensing under the **GNU General Public License v2.0 or later (GPL-2.0-or-later)**.
- Bundled Tolkien fan fonts in [`fonts/`](fonts/) remain subject to their respective original creators' freeware / non-commercial licenses.

---

## Official Credentials

<p align="center">
  <em>To close things off on a scientifically rigorous note &mdash; peer-reviewed, compiler-warning-ignored, and certified ready to migrate to the next machine (where it will definitely work too, probably).</em>
</p>

<p align="center">
  <img src="docs/assets/certified-vibe-coder.jpg" alt="Harvard School of Vibe Coding &amp; Intuitive Computation — Certifide Vibe Coder diploma conferred on Diamond Paz" width="760" />
  <br />
  <sub><em>Specialization: No Tests, Just Vibes &bull; Minor: Copy-Pasting from Stack Overflow &bull; Verified with 100% unearned confidence (and 179 passing tests, don&rsquo;t tell the Dean).</em></sub>
</p>
