# LaTeX in VS Code & Antigravity IDE — Complete Bilingual Workflow Kit

![Platform](https://img.shields.io/badge/OS-Windows%20(macOS%2FLinux%20manual)-0078D4?style=flat-square)
![Editors](https://img.shields.io/badge/IDE-VS%20Code%20%26%20Antigravity%20IDE-6E56CF?style=flat-square)
![Templates](https://img.shields.io/badge/Templates-22%20(EN%20%2B%20HE%20RTL)-2E8555?style=flat-square)
![PDF Themes](https://img.shields.io/badge/PDF%20Viewer-6%20GPU%20Themes%20%2B%202x%20HiDPI-5E81AC?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-gray?style=flat-square)

A turnkey, reproducible **mathematical LaTeX environment** for **VS Code** and **Antigravity IDE** supporting both **English (`pdfLaTeX` / `XeLaTeX`)** and **Hebrew RTL (`XeLaTeX` + `polyglossia`)** — complete with **22 generic, personalizable templates + compiled preview PDFs**, **conflict-free LaTeX-mode keybindings**, **Smart Math Helper v1.4.3 (`$`/`$$` auto-close, 36 context-aware Greek letters & 19 math/diff-geo/blackboard-bold wrappers)**, **live `$$...$$` Math Preview**, **fast single-pass & multi-pass recipes**, **2× HiDPI rendering**, **Okular-grade smooth PDF navigation & Wacom/stylus vector ink**, and a **non-destructive 6-theme GPU PDF viewer switcher** that auto-syncs with your IDE's Light/Dark mode.

> **Live Showcase & Documentation:**
> - **[Interactive Showcase & Template Browser (GitHub Pages)](https://diamond-paz.github.io/LaTeX-IDE-Workflow/)** — Try all 6 PDF reading themes live & filter all 22 templates.
> - **[Complete From-Scratch Rebuild Guide](docs/REBUILD_FROM_SCRATCH.md)** — Every binary, package, font, setting, recipe, keybinding, snippet, and PDF.js patch explained down to the last key.
> - **[Keybindings & Snippets Reference](docs/KEYBINDINGS_AND_SNIPPETS.md)** — Every shortcut, `when`-clause, tab trigger, and built-in math macro.
> - **[5-Level LaTeX + Keybindings Mastery Plan](LATEX_MASTERY_PLAN.md)** — Progressive training roadmap with drills, curated books, and communities.
> - **[Optional To-Do & Future Ideas](TODO.md)** — Backlog of deferred upgrades (Aniron/Elvish math fonts, `.sty` package, HyperSnips, linting, etc.).

---

## Highlights

- **One-Key Document Launcher (`Ctrl+Alt+N`):** From *any* tab in your editor, open a brand-new unsaved `.tex` file with a searchable **22-template picker** (zero duplicate entries). Hit `Ctrl+S` to Save As straight into your course folder and auto-compile.
- **Automatic Engine & Recipe Switching:** Fast single-pass `pdflatex (fast)` by default for English homework/exams; automatic `xelatex (fast)` or multi-pass `latexmk` via line-1 `%!LW recipe=...` magic comments for Hebrew RTL, modern fonts, and lecture notes with TOCs.
- **Okular-Parity 6-Theme GPU PDF Viewer + 64-Page Cache + Wacom Vector Ink:** One-shot GPU-baked affine theme passes (`0.00 ms` per-frame filter overhead) preserve every box fill, parchment tint, and 3D `pgfplots` color across **Original White**, **Nord Light**, **Firefox Sepia**, **Nord Dark**, **Darker (Obsidian)**, and **Pure B&W Inverted** — paired with a 64-page RAM cache (`patch-fast-viewer.py`), zero-delay Spacebar pan, smooth 131%-tuned kinetic dragging, 1%-precision cursor zoom, seamless continuous scrolling, dynamic Pages sidebar, and a pooled GPU `<canvas>` Wacom/mouse ink engine (Pen, 3-size Highlighter, dashed-circle Eraser, and automatic `<doc>_annotated.pdf` persistence) with **zero alteration to the base `.pdf` on disk**. Pressing **`Ctrl+Alt+T`** flips both IDE and PDF between Light and Dark automatically.
- **LaTeX Smart Math Helper (v1.4.3) + Live `$$...$$` Math Preview:** Bundled local extension (`paz-local.latex-dollar-autoclose`) provides `$` → `$|$`, `$$` → `$$|$$`, symmetric `Backspace` (`$$|$$` → `$|$`), **36 context-aware Greek shortcuts** (`lam` → `$\lambda$` in prose vs. `\lambda` in math), **19 math / differential-geometry / blackboard-bold wrappers** (`pard`, `lid`, `nab`, `dcov`, `bar`, `tilde`, `mfr`, `dot`, `ddot`, `prime`, `pprime`, `norm`, `nnorm`, `inn`, `times`, `comp`, `RR`, `PP`, `EE`), `F11` Full-Screen + Compact Mode sync, and the loopback ink persistence server. Paired with `scripts/patch-math-preview.py` and `scripts/patch-fast-viewer.py`.
- **Conflict-Free "LaTeX Mode" Shortcuts:** Every LaTeX shortcut sits at the bottom of `keybindings.json` gated by `editorTextFocus && editorLangId == latex`, so Python, Java, Markdown, and global shortcuts remain 100% untouched.
- **Bit-for-Bit Verified Snippet Pipeline:** Edit any `.tex` file in `templates/` and run `python scripts/sync-snippets.py` to regenerate properly escaped `latex.json` for both VS Code and Antigravity IDE with round-trip verification.

---

## Quick Start (Windows — 5 Minutes)

### 1. Install Prerequisites
```powershell
winget install MiKTeX.MiKTeX
winget install StrawberryPerl.StrawberryPerl
winget install Python.Python.3.12
```
Restart your terminal/editor once, update MiKTeX Console once, and install the **LaTeX Workshop** extension:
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

# Preview changes first (optional):
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1 -DryRun

# Install LaTeX settings, keybindings, 22 templates, custom fonts, PDF themes, Smart Math Helper & $$ preview:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1

# Want the exact IDE themes (Better Selenized Light / Catppuccin Macchiato), zoom & UX prefs too?
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1 -IncludeIdePreferences
```
*(Existing `settings.json` and `keybindings.json` are backed up automatically with timestamps before merging.)*

### 3. Automatic Author Personalization (`config/user.local.json`)
All templates in this repository ship with generic placeholders (`Your Name` / `השם שלך`). On first run, `scripts\install-all.ps1` prompts once for your English name, Hebrew name, and email, saves them to gitignored `config/user.local.json`, and injects them into your local IDE snippets automatically. To update your profile later, edit `config/user.local.json` (see [`config/user.example.json`](config/user.example.json)) and re-run:
```powershell
python scripts\sync-snippets.py
```
Then reload your editor (`Ctrl+Shift+P` → `Developer: Reload Window`) and press **`Ctrl+Alt+N`**!

> **Want to build everything manually (or on macOS/Linux)?** Follow the step-by-step **[Complete From-Scratch Rebuild Guide](docs/REBUILD_FROM_SCRATCH.md)**.

---

## Template Catalog (`Ctrl+Alt+N` — 22 Templates + Previews)

Every template has both its `.tex` source and a pre-compiled `.pdf` preview right in [`templates/`](templates/).

### Homework (7)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Homework(English)-Boxes`** | `pdfLaTeX` | Floating-tab darker gray `question` + white `questionwhite` / `notebox` cards | [`.tex`](templates/Homework(English)-Boxes.tex) · [`.pdf`](templates/Homework(English)-Boxes.pdf) |
| **`Homework(English)-Classic`** | `pdfLaTeX` | Clean unboxed Problem + bold-slanted `Solution.`, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, `\colmat` | [`.tex`](templates/Homework(English)-Classic.tex) · [`.pdf`](templates/Homework(English)-Classic.pdf) |
| **`Homework(English)-Modern`** | `XeLaTeX` | Sans-serif `Segoe UI` + dividers + `TikZ`/`pgfplots` graphs | [`.tex`](templates/Homework(English)-Modern.tex) · [`.pdf`](templates/Homework(English)-Modern.pdf) |
| **`Homework(English)-MiddleEarth`** | `XeLaTeX` | **Aniron** prose, **AMS Euler** math, **Elvish Ring NFI** italics, `\gold{}`, 60 cycling **Angerthas** QED runes | [`.tex`](templates/Homework(English)-MiddleEarth.tex) · [`.pdf`](templates/Homework(English)-MiddleEarth.pdf) |
| **`Homework(Hebrew)-Boxes`** | `XeLaTeX` | Hebrew RTL `David` + floating-tab cards + `\hebletter` (א–ת) | [`.tex`](templates/Homework(Hebrew)-Boxes.tex) · [`.pdf`](templates/Homework(Hebrew)-Boxes.pdf) |
| **`Homework(Hebrew)-Classic`** | `XeLaTeX` | Hebrew RTL unboxed `David` `שאלה` + bold-slanted `פתרון.`, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, `\colmat` | [`.tex`](templates/Homework(Hebrew)-Classic.tex) · [`.pdf`](templates/Homework(Hebrew)-Classic.pdf) |
| **`Homework(Hebrew)-Modern`** | `XeLaTeX` | Hebrew RTL `Segoe UI` + dividers + `TikZ`/`pgfplots` graphs | [`.tex`](templates/Homework(Hebrew)-Modern.tex) · [`.pdf`](templates/Homework(Hebrew)-Modern.pdf) |

### Lecture Notes (7)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`LectureNotes(English)-Boxes`** | `latexmk` | Double-rule title + TOC + violet/gray callout boxes | [`.tex`](templates/LectureNotes(English)-Boxes.tex) · [`.pdf`](templates/LectureNotes(English)-Boxes.pdf) |
| **`LectureNotes(English)-Classic`** | `latexmk` | Classic unboxed academic notes (Title Page, TOC, shared counters) | [`.tex`](templates/LectureNotes(English)-Classic.tex) · [`.pdf`](templates/LectureNotes(English)-Classic.pdf) |
| **`LectureNotes(English)-Modern`** | `latexmk (xelatex)` | Bold sans headings, `Georgia` body, 3D surface + 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(English)-Modern.tex) · [`.pdf`](templates/LectureNotes(English)-Modern.pdf) |
| **`LectureNotes(English)-Shiri`** | `latexmk` | Floating white title pills on white & gray boxes, `[1.1]` equation tags | [`.tex`](templates/LectureNotes(English)-Shiri.tex) · [`.pdf`](templates/LectureNotes(English)-Shiri.pdf) |
| **`LectureNotes(Hebrew)-Boxes`** | `latexmk (xelatex)` | Hebrew RTL double-rule title + `תוכן העניינים` + violet `keybox` | [`.tex`](templates/LectureNotes(Hebrew)-Boxes.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Boxes.pdf) |
| **`LectureNotes(Hebrew)-Modern`** | `latexmk (xelatex)` | Hebrew RTL modern notes with 3D surface & 2D vector-field `pgfplots` | [`.tex`](templates/LectureNotes(Hebrew)-Modern.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Modern.pdf) |
| **`LectureNotes(Hebrew)-Shiri`** | `latexmk (xelatex)` | Hebrew RTL classic unboxed `David`, centered title page, TOC, shared counters | [`.tex`](templates/LectureNotes(Hebrew)-Shiri.tex) · [`.pdf`](templates/LectureNotes(Hebrew)-Shiri.pdf) |

### Exams / Tests (4)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Exam(English)-Modern`** | `XeLaTeX` | Dotted ID/Seat boxes, golden banner, rules, graph-grid answer area | [`.tex`](templates/Exam(English)-Modern.tex) · [`.pdf`](templates/Exam(English)-Modern.pdf) |
| **`Exam(English)-Classic`** | `pdfLaTeX` | Classic cover table, rules, double-ruled framed answer boxes | [`.tex`](templates/Exam(English)-Classic.tex) · [`.pdf`](templates/Exam(English)-Classic.pdf) |
| **`Exam(Hebrew)-Modern`** | `XeLaTeX` | Hebrew RTL dotted `מס׳ ת.ז.` / `מס׳ נבחן/ת` boxes, banner, graph-grid | [`.tex`](templates/Exam(Hebrew)-Modern.tex) · [`.pdf`](templates/Exam(Hebrew)-Modern.pdf) |
| **`Exam(Hebrew)-Classic`** | `XeLaTeX` | Hebrew RTL `David` cover table, `בהצלחה!!!`, double-ruled answer boxes | [`.tex`](templates/Exam(Hebrew)-Classic.tex) · [`.pdf`](templates/Exam(Hebrew)-Classic.pdf) |

### Summaries & 3-Column Formula Sheets (4)
| Template | Engine | Style | Files |
| :--- | :--- | :--- | :--- |
| **`Summary(English)`** | `pdfLaTeX` | Per-section theorem/def/prop/example/remark summary, `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox` framing | [`.tex`](templates/Summary(English).tex) · [`.pdf`](templates/Summary(English).pdf) |
| **`Summary(Hebrew)`** | `XeLaTeX` | Dense Hebrew RTL summary with `tikz-cd`, centered `\coloneqq`, blue `\term{}`, `notebox`, fake-slanted `David` remarks | [`.tex`](templates/Summary(Hebrew).tex) · [`.pdf`](templates/Summary(Hebrew).pdf) |
| **`FormulaSheet(English)-3Col`** | `pdfLaTeX` | A4 landscape 3-column checkerboard Gray/White floating-header cards | [`.tex`](templates/FormulaSheet(English)-3Col.tex) · [`.pdf`](templates/FormulaSheet(English)-3Col.pdf) |
| **`FormulaSheet(Hebrew)-3Col`** | `XeLaTeX` | Hebrew RTL A4 landscape 3-column checkerboard floating-header cards | [`.tex`](templates/FormulaSheet(Hebrew)-3Col.tex) · [`.pdf`](templates/FormulaSheet(Hebrew)-3Col.pdf) |

---

## Live 6-Theme PDF Viewer & 2× HiDPI

Hover (or click) the page-theme icon in LaTeX Workshop's PDF toolbar to switch instantaneously (0 ms GPU SVG `<feColorMatrix>` filter — all card fills and 3D plot colors stay intact):

| # | Theme | Paper | Ink | Auto-Sync |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Original White** | `#FFFFFF` | `#000000` | Manual |
| 2 | **Nord Light** | `#ECEFF4` | `#3B4252` | Auto in IDE **Light Mode** |
| 3 | **Firefox Sepia** | `#F4ECD8` | `#5B4636` | Manual |
| 4 | **Nord Dark** | `#2E3440` | `#D8DEE9` | Auto in IDE **Dark Mode** |
| 5 | **Darker (Obsidian)** | `#181A1F` | `#D0D5DF` | Manual |
| 6 | **Pure B&W Inverted** | `#000000` | `#FFFFFF` | Manual |

> Whenever a LaTeX Workshop extension update resets `viewer.html`, `latex-language-configuration.json`, or `find.js`, re-run [`scripts/pdf-themes/install-pdf-themes.bat`](scripts/pdf-themes/install-pdf-themes.bat), [`scripts/latex-dollar-autoclose/install-dollar-autoclose.bat`](scripts/latex-dollar-autoclose/install-dollar-autoclose.bat), and `python scripts/patch-math-preview.py`.

---

## Essential Shortcuts & Inline Triggers

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| **`Ctrl+Alt+N`** | Global | New unsaved `.tex` tab + 22-template picker |
| **`Ctrl+Alt+T`** | Global | Toggle IDE Light/Dark (auto-switches PDF Nord Light ↔ Nord Dark) |
| **`Ctrl+S`** / **`Ctrl+Enter`** | `.tex` only | Auto-build on save / Manual build |
| **`Ctrl+Alt+V`** | `.tex` only | Open / focus live PDF preview |
| **`Alt+Enter`** / **`Ctrl+Click`** | `.tex` / PDF | Forward & Inverse SyncTeX |
| **`Ctrl+Alt+C`** | `.tex` only | Clean aux files (`.aux`, `.log`, `.fls`, …) |
| **`Ctrl+E`** | `.tex` only | Wrap selection in `\begin{...}...\end{...}` |
| **`Ctrl+Shift+M`** | `.tex` only | Insert / wrap selection in inline math `$ ... $` |
| **`Ctrl+Alt+A`** | `.tex` only | Insert / wrap selection in `\left\| ... \right\|` |
| **`Ctrl+Alt+H`** | `.tex` only | Insert `Homework(English)-Boxes` template |

**Inline math triggers (12 total — `prefix` + `Tab`):** `qbox`, `aln`, `frac`, `pmat`, `vmat`, `thm`, `def`, `cor`, `claim`, `prop`, `prf`, `env`.  
**Context-aware Greek (36) & math/diff-geo/blackboard-bold wrappers (19) (`prefix` + `Tab`):** `alp`, `bet`, `gamm`, `lam`, `phi` (`\varphi`), `thet`, `Gamm`, `Thet`, … + `pard`, `lid`, `nab`, `dcov`, `bar`, `tilde`, `mfr`, `dot`, `ddot`, `prime`, `pprime`, `norm`, `nnorm`, `inn`, `times`, `comp`, `RR`, `PP`, `EE` (auto-wrapped in `$...$` outside math mode, bare inside math!).  
**Smart math delimiters & `$$...$$` preview:** `$` → `$|$`, `$$` → `$$|$$`, `Backspace` at `$$|$$` → `$|$`, clean overtype, and live Math Preview on `$$...$$`.  
Full reference: **[docs/KEYBINDINGS_AND_SNIPPETS.md](docs/KEYBINDINGS_AND_SNIPPETS.md)**.

---

## Repository Structure

```text
├── config/                     # Portable JSON settings, keybindings, extensions & package manifest
├── docs/                       # Exhaustive rebuild guide, keybindings reference & GitHub Pages site
├── fonts/                      # Bundled Middle-Earth fonts (Aniron, Elvish Ring NFI, Angerthas, Cirth)
├── practice/                   # Hands-on starter exercise (jacobian_exercise/jacobian_exercise.tex)
├── scripts/                    # Installer, fonts, snippet sync, PDF themes, Smart Math Helper & $$ preview patch
├── templates/                  # All 22 .tex templates + 22 pre-compiled preview .pdf files
├── LATEX_MASTERY_PLAN.md       # 5-Level LaTeX + keybindings mastery roadmap (books, forums, drills)
├── TODO.md                     # Optional backlog & future workflow ideas
└── README.md                   # You are here
```

---

## License

Released under the [MIT License](LICENSE). Custom Tolkien fan fonts in `fonts/` remain subject to their respective original creators' non-commercial/freeware licenses.
