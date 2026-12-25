<div align="center">
  <img src="docs/assets/zournalpp-logo.png" alt="Zournal++ & LaTeX IDE Workflow Logo" width="116" height="116" />
  <h1>LaTeX-IDE-Workflow &amp; Zournal++</h1>
  <p><strong>A complete, bilingual (English + Hebrew RTL) mathematical LaTeX environment for VS Code &amp; Antigravity IDE paired with Zournal++ for stylus PDF annotation and dynamic themes.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/OS-Windows%20(macOS%2FLinux%20manual)-0078D4?style=flat-square" alt="OS: Windows" />
    <img src="https://img.shields.io/badge/IDE-VS%20Code%20%26%20Antigravity%20IDE-6E56CF?style=flat-square" alt="IDE: VS Code & Antigravity IDE" />
    <img src="https://img.shields.io/badge/Templates-22%20(EN%20%2B%20HE%20RTL)-2E8555?style=flat-square" alt="22 Templates" />
    <img src="https://img.shields.io/badge/Primary%20Annotator-Zournal%2B%2B%20(Recommended)-2ea043?style=flat-square" alt="Primary Annotator: Zournal++" />
    <img src="https://img.shields.io/badge/License-MIT%20(Zournal%2B%2B%3A%20GPL--2.0%2B)-gray?style=flat-square" alt="License: MIT" />
  </p>

  <p>
    <a href="#quick-start-windows--5-minutes">Quick Start</a> •
    <a href="#visual-showcase">Visual Showcase</a> •
    <a href="#choosing-the-right-pdf-tool">Comparison</a> •
    <a href="docs/WORKFLOW_TUTORIAL.md"><strong>End-to-End Walkthrough Tutorial</strong></a> •
    <a href="https://diamond-paz.github.io/LaTeX-IDE-Workflow/">Interactive Showcase</a> •
    <a href="#roadmap">Roadmap</a> •
    <a href="#acknowledgements--built-with">Acknowledgements</a>
  </p>
</div>

---

> **New here?** Start with the **[End-to-End Walkthrough Tutorial](docs/WORKFLOW_TUTORIAL.md)** to practice the entire workflow from compiling your first template in VS Code to annotating PDFs in **Zournal++** with clean white `_annotated.pdf` exports.
>
> **More Documentation:**
> - **[Interactive Showcase & Template Browser (GitHub Pages)](https://diamond-paz.github.io/LaTeX-IDE-Workflow/)** — Preview all 6 IDE PDF themes live & filter all 22 templates.
> - **[Complete From-Scratch Rebuild Guide](docs/REBUILD_FROM_SCRATCH.md)** — Every binary, TeX package, font, setting, recipe, keybinding, snippet, and PDF.js patch explained step by step.
> - **[Keybindings & Snippets Reference](docs/KEYBINDINGS_AND_SNIPPETS.md)** — Every shortcut, `when`-clause, tab trigger, and built-in math macro.
> - **[5-Level LaTeX + Keybindings Mastery Plan](LATEX_MASTERY_PLAN.md)** — Progressive training roadmap with drills, books, and communities.
> - **[Roadmap & Deferred Backlog](TODO.md)** — Upcoming native VS Code ↔ Zournal++ integration and optional upgrades.

---

## Visual Showcase

### 1. Dynamic Theme Switcher & Side-by-Side Comparison (Original White · Sepia · Dracula)

<p align="center">
  <img src="docs/assets/theme-switcher-comparison.svg" alt="Dynamic Theme Switcher and Light vs Sepia vs Dracula Comparison" width="100%" />
</p>

### 2. Shared PDF Annotation Workflow (`.xopp` + Clean White `_annotated.pdf`)

<p align="center">
  <img src="docs/assets/shared-pdf-workflow.svg" alt="Shared PDF Annotation Workflow between VS Code LaTeX and Zournal++" width="100%" />
</p>

<details>
<summary><strong>Live Desktop Screenshots & GIFs (Capture Slots — Click to Expand)</strong></summary>

Drop live desktop captures into [`docs/screenshots/`](docs/screenshots/README.md) (see [docs/screenshots/README.md](docs/screenshots/README.md) for privacy-safe capture sizes and instructions using the bundled starter exercise):

- `docs/screenshots/zournal-floating-toolbox.png` — **Zournal++** floating toolbox, pure-black Windows title bars, `#fee7c4` graph canvas & dynamic themes
- `docs/screenshots/zournal-themes-side-by-side.png` — Theme switcher drag-and-drop popover & live Light / Sepia / Dark side-by-side comparison
- `docs/screenshots/shared-pdf-export-white.png` — Shared `.xopp` + `_annotated.pdf` workflow showing dark-mode screen rendering vs. clean white PDF export
- `docs/screenshots/vscode-pdf-reader-ink.png` — Enhanced **LaTeX Workshop PDF Reader** in VS Code with adaptive black ink, GPU themes, and page counter

</details>

---

## Choosing the Right PDF Tool

This workflow pairs **LaTeX-IDE-Workflow** (in VS Code / Antigravity IDE) with its companion portable desktop app **Zournal++** (fork of Xournal++ `v1.3.8`). All three tools share the same `_annotated.pdf` suffix so exports stay clean and predictable:

> **Recommendation:** Use **Zournal++** as your **primary, recommended tool** for daily stylus note-taking, heavy PDF annotation, and active ongoing development. Use the enhanced **LaTeX Workshop PDF Reader** right inside VS Code for instant compile previews, SyncTeX jumps, and quick inline markup. **Zournal PDF Studio** is **experimental and not yet stable**.

| Capability | **Zournal++** *(Companion Desktop App — Primary)* | **LaTeX Workshop PDF Reader** *(This Repo — Stable)* | **Zournal PDF Studio** *(This Repo — Experimental)* |
| :--- | :--- | :--- | :--- |
| **Status** | **Primary & Recommended** (active development focus) | **Stable** (built into the VS Code LaTeX loop) | **Experimental — Not Yet Stable** (low priority) |
| **Best For** | Full stylus note-taking, multi-PDF tabs, scratchpad math, deep annotation | Side-by-side live LaTeX editing, bidirectional SyncTeX, fast quick markup | Prototyping Zournal++ features inside a VS Code webview |
| **Engine** | Native C++20 / GTK3 / Cairo / Poppler / QPDF | Patched PDF.js viewer + pooled GPU `<canvas>` ink | Standalone VS Code Custom Editor (`pdfjs-dist` + `pdf-lib`) |
| **Themes** | **19 dynamic themes** + 6 drag-and-drop quick slots + dynamic `.gpl` palettes | **6 GPU-baked themes** auto-synced with IDE Light/Dark (`Ctrl+Alt+T`) | 19 themes + drag-and-drop quick slots |
| **Stylus & Cursors** | Native WinInk pressure ink, Button 1 hold-to-erase, Button 2 drag-zoom | Always-visible RAF-coalesced reticle cursors (Pen/Highlighter/Eraser), adaptive black pen, Stylus Button 1 & 2 | Mass-spring canvas ink, reticle cursors, Stylus Button 1 & 2 |
| **Navigation & Chrome** | Okular kinetic drag, Hold `Space`, Middle-Drag & `Z` zoom, PDF Grid (`G`), dark Win32 title bars, OS Full View (`Ctrl+Shift+F`), multi-file tabs | Okular 105% drag, zero-delay Hold `Space`, 64-page RAM cache, page counter, `F11` Full-Screen Compact Mode | Okular kinetic drag, Hold `Space`, GPU zoom, PDF Grid (`G`), `Ctrl+Shift+F` Full View |
| **Saved Files** | `<doc>.xopp` + clean white `<doc>_annotated.pdf` (1st-stroke auto-save) | `<doc>.ink.json` + clean white `<doc>_annotated.pdf` (800 ms auto-save) | `<doc>.xopp` + clean white `<doc>_annotated.pdf` (1st-stroke auto-save) |
| **SyncTeX** | Planned via native VS Code ↔ Zournal++ integration | Native bidirectional SyncTeX (`Alt+Enter` / `Ctrl+Click`) | Not built-in |

---

## Core Highlights

- **One-Key Bilingual Template Launcher (`Ctrl+Alt+N`):** Open an unsaved `.tex` tab from anywhere with a searchable **22-template picker** (English `pdfLaTeX`/`XeLaTeX` + Hebrew RTL `XeLaTeX` + `polyglossia`). Hit `Ctrl+S` to save and auto-compile via per-file `%!LW recipe=...` magic comments.
- **Smart Math Helper (`paz-local.latex-dollar-autoclose`) + Live `$$...$$` Preview:** Automatic `$` → `$|$` and `$$` → `$$|$$` delimiters, symmetric `Backspace`, **36 context-aware Greek shortcuts** (`lam` → `$\lambda$` in prose vs. `\lambda` in math), **19 math / differential-geometry / blackboard-bold wrappers** (`pard`, `lid`, `nab`, `dcov`, `norm`, `RR`, …), `F11` Full-Screen + Compact Mode sync, and live `$$...$$` Math Preview.
- **Enhanced LaTeX Workshop PDF Reader:** One-shot GPU-baked 6-theme switcher (`0.00 ms` per-frame filter overhead) that auto-syncs with IDE Light/Dark (`Ctrl+Alt+T`), 64-page RAM cache, 2× HiDPI rendering, Okular-tuned kinetic drag, zero-delay `Space` hold-to-pan, always-visible Pen/Highlighter/Eraser reticle cursors, default **adaptive black** ink, Huion/Wacom stylus button support, and automatic clean white `<doc>_annotated.pdf` export.
- **Conflict-Free "LaTeX Mode" Shortcuts:** Every LaTeX keybinding is gated by `editorTextFocus && editorLangId == latex`, keeping Python, C++, Markdown, and global shortcuts untouched.
- **Companion Portable Zournal++ Workflow:** Pair VS Code with **Zournal++** for multi-file tabs, 19 dynamic themes, PDF graph grid overlay (`G`), pure-black Windows title bars, embedded LaTeX dialogs (`675 × 415`), and shared `.xopp` + `_annotated.pdf` files.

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

# Install settings, keybindings, 22 templates, fonts, PDF Reader themes/ink & Smart Math Helper:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1

# Add -IncludeIdePreferences to also apply paired IDE themes & editor UX defaults
```
*(Existing `settings.json` and `keybindings.json` are backed up automatically with timestamps before merging.)*

### 3. Automatic Author Personalization (Privacy-Safe)
Templates ship with generic placeholders (`Your Name` / `השם שלך`). On first run, `install-all.ps1` prompts once and saves your details locally to gitignored `config/user.local.json` (see [`config/user.example.json`](config/user.example.json)). Re-run `python scripts\sync-snippets.py` anytime you update it, then run **`Developer: Reload Window`** and press **`Ctrl+Alt+N`**!

### 4. Launch Companion Zournal++ (Recommended for Stylus Note-Taking)
From your cloned **Zournal++** folder (isolated portable build — never touches stock Xournal++):
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch-zournal.ps1
```
*(Optional: install the experimental **Zournal PDF Studio** extension separately via `scripts\paz-pdf-studio\install-pdf-studio.ps1` — see [`scripts/paz-pdf-studio/README.md`](scripts/paz-pdf-studio/README.md).)*

---

## Essential Hotkeys

### VS Code / Antigravity IDE (`LaTeX-IDE-Workflow`)
| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| **`Ctrl+Alt+N`** | Global | New unsaved `.tex` tab + **22-template picker** |
| **`Ctrl+Alt+T`** | Global | Toggle IDE Light/Dark (auto-switches PDF **Nord Light ↔ Nord Dark**) |
| **`Ctrl+S`** / **`Ctrl+Enter`** | `.tex` only | Save & auto-compile / Manual build |
| **`Ctrl+Alt+V`** | `.tex` only | Open / focus split **LaTeX Workshop PDF Reader** |
| **`Alt+Enter`** / **`Ctrl+Click`** | `.tex` / PDF | Forward & Inverse SyncTeX |
| **`Ctrl+Alt+C`** | `.tex` only | Clean aux clutter (`.aux`, `.log`, `.fls`, …) |
| **`Ctrl+E`** / **`Ctrl+Shift+M`** / **`Ctrl+Alt+A`** | `.tex` only | Wrap in `\begin{...}`, inline `$ ... $`, or `\left\| ... \right\|` |
| **`P`** / **`L`** / **`E`** / **`H`** / **`T`** | PDF Reader | Pen (adaptive black) / Highlighter / Eraser / Hand / Cycle 6 GPU Themes |
| **Hold `Space`** / **Middle-Drag** | PDF Reader | Zero-delay Hand pan / Smooth continuous zoom |
| **Stylus Btn 1 (Hold)** / **Btn 2 (Hold+Drag)** | PDF Reader | Temporary Eraser / Continuous zoom |

### Companion Zournal++ (Primary Annotator)
| Shortcut | Action |
| :--- | :--- |
| **`P`** / **`L`** / **`E`** / **`H`** / **`S`** | Pen / Highlighter *(focus left sidebar)* · Eraser *(tap toggle / hold temp)* · Hand · Lasso |
| **Hold `Space`** / **Middle-Drag** / **`Z`** | Temporary kinetic Hand pan / Continuous drag-zoom / Eyeglass zoom toggle |
| **`T`** / **`G`** / **`W`** | Cycle 6 quick themes (drag-and-drop customizable) / Toggle 5 mm PDF grid / Fit Width ↔ Page |
| **`Ctrl+Shift+F`** / **`Ctrl+Shift+X`** | Complete OS Full View (hides all bars & tabs) / Insert LaTeX dialog (`675 × 415`) |
| **`Ctrl+T`** / **`Ctrl+W`** / **`Ctrl+Shift+T`** / **`Ctrl+Tab`** | New blank tab / Close tab / Reopen closed tab / Next tab |

Full reference: **[docs/KEYBINDINGS_AND_SNIPPETS.md](docs/KEYBINDINGS_AND_SNIPPETS.md)**.

---

## Template Catalog (`Ctrl+Alt+N` — 22 Bilingual Templates + Previews)

<details>
<summary><strong>Browse All 22 Templates (Homework, Lecture Notes, Exams, Summaries & 3-Column Formula Sheets)</strong></summary>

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

#### Lecture Notes (7)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`LectureNotes(English)-Boxes`** | `latexmk` | Double-rule title + TOC + violet/gray callout boxes | [`.tex`](templates/LectureNotes(English)-Boxes.tex) · [`.pdf`](templates/LectureNotes(English)-Boxes.pdf) |
| **`LectureNotes(English)-Classic`** | `latexmk` | Classic unboxed academic notes (Title Page, TOC, shared counters) | [`.tex`](templates/LectureNotes(English)-Classic.tex) · [`.pdf`](templates/LectureNotes(English)-Classic.pdf) |
| **`LectureNotes(English)-Modern`** | `latexmk (xelatex)` | Bold sans headings, `Georgia` body, 3D surface + 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(English)-Modern.tex) · [`.pdf`](templates/LectureNotes(English)-Modern.pdf) |
| **`LectureNotes(English)-Shiri`** | `latexmk` | Floating white title pills on white & gray boxes, `[1.1]` equation tags | [`.tex`](templates/LectureNotes(English)-Shiri.tex) · [`.pdf`](templates/LectureNotes(English)-Shiri.pdf) |
| **`LectureNotes(Hebrew)-Boxes`** | `latexmk (xelatex)` | Hebrew RTL double-rule title + `תוכן העניינים` + violet `keybox` | [`.tex`](templates/LectureNotes(Hebrew)-Boxes.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Boxes.pdf) |
| **`LectureNotes(Hebrew)-Modern`** | `latexmk (xelatex)` | Hebrew RTL modern notes with 3D surface & 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(Hebrew)-Modern.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Modern.pdf) |
| **`LectureNotes(Hebrew)-Shiri`** | `latexmk (xelatex)` | Hebrew RTL classic unboxed `David`, centered title page, TOC, shared counters | [`.tex`](templates/LectureNotes(Hebrew)-Shiri.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Shiri.pdf) |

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

1. **Primary Focus — Zournal++:** Ongoing stability, stylus & drag-zoom polish, and deferred UI enhancements directly in the native **Zournal++** desktop fork.
2. **Native VS Code ↔ Zournal++ Integration:** Configure VS Code / LaTeX Workshop to open compiled PDFs directly inside **Zournal++** and automatically refresh/reload the open PDF inside Zournal++ every time LaTeX finishes compiling — reusing the existing tab and preserving active `.xopp` annotations seamlessly.
3. **Zournal PDF Studio (Experimental / Low Priority):** Kept isolated on its own branch as a webview exploration; active engineering focus remains on **Zournal++** and native VS Code ↔ Zournal++ integration.

See [TODO.md](TODO.md) for the full optional backlog.

---

## Repository Structure

```text
├── config/                     # Portable JSON settings, keybindings, extensions & TeX package manifest
├── docs/                       # Walkthrough tutorial, rebuild guide, keybindings ref, assets & GitHub Pages
├── fonts/                      # Bundled Middle-Earth fonts (Aniron, Elvish Ring NFI, Angerthas, Cirth)
├── practice/                   # Hands-on starter exercise (practice/jacobian_exercise/jacobian_exercise.tex)
├── scripts/                    # Installer, fonts, snippet sync, PDF Reader themes/ink, Smart Math Helper
├── templates/                  # All 22 bilingual .tex templates + 22 pre-compiled preview .pdf files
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
| **[KDE Okular](https://invent.kde.org/graphics/okular)** ([okular.kde.org](https://okular.kde.org/)) | Open-source interaction reference for smooth kinetic panning and continuous drag-to-zoom | GPL-2.0-or-later |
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

### Libraries, TeX Ecosystem & Native Build Toolchain
| Library / Tool | Role | License |
| :--- | :--- | :--- |
| **[PDF.js](https://mozilla.github.io/pdf.js/)** ([mozilla/pdf.js](https://github.com/mozilla/pdf.js)) | Web-standards PDF rendering engine powering LaTeX Workshop's viewer and experimental Zournal PDF Studio | Apache-2.0 |
| **[pdf-lib](https://pdf-lib.js.org/)** ([Hopding/pdf-lib](https://github.com/Hopding/pdf-lib)) | Vector stroke embedding for clean white `<doc>_annotated.pdf` exports in Node.js | MIT |
| **[MiKTeX](https://github.com/MiKTeX/miktex)**, **[Strawberry Perl](https://github.com/StrawberryPerl/Perl-Dist-Strawberry)**, **[latexmk](https://ctan.org/pkg/latexmk)** *(John Collins)* | Local `pdfLaTeX` / `XeLaTeX` engines and multi-pass compilation toolchain | MiKTeX / GPL / Artistic |
| **[GTK 3](https://www.gtk.org/)**, **[GLib](https://gitlab.gnome.org/GNOME/glib)**, **[Cairo](https://www.cairographics.org/)**, **[Poppler](https://poppler.freedesktop.org/)**, **[QPDF](https://github.com/qpdf/qpdf)**, **[GtkSourceView 4](https://gitlab.gnome.org/GNOME/gtksourceview)**, **[Fontconfig](https://gitlab.freedesktop.org/fontconfig/fontconfig)** | Native desktop UI, 2D vector ink, RAM-backed PDF rendering, QPDF export, and portable font discovery in **Zournal++** | LGPL-2.1 / MPL-1.1 / GPL-2.0+ / Apache-2.0 / MIT |
| **[CMake](https://gitlab.kitware.com/cmake/cmake)**, **[Ninja](https://github.com/ninja-build/ninja)**, **[MSYS2 UCRT64](https://github.com/msys2)**, **[Win32 DWM API (`dwmapi`)](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/nf-dwmapi-dwmsetwindowattribute)** | Portable Windows build toolchain and pure-black Win32 title bar attributes (`DwmSetWindowAttribute`) in **Zournal++** | BSD-3 / Apache-2.0 / Win32 SDK |

---

## License

- **LaTeX-IDE-Workflow** (this repository) is released under the **[MIT License](LICENSE)**.
- The companion **Zournal++** desktop fork preserves upstream Xournal++ licensing under the **GNU General Public License v2.0 or later (GPL-2.0-or-later)**.
- Bundled Tolkien fan fonts in [`fonts/`](fonts/) remain subject to their respective original creators' freeware / non-commercial licenses.
