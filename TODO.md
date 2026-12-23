# Optional To-Do & Future Ideas Roadmap

A living backlog of optional upgrades, experiments, and workflow ideas that came up while building this environment — intentionally deferred until needed so the daily setup stays fast and clean.

---

## 1. Standalone PDF Reader & Viewer Evolution
- [ ] **Standalone dedicated PDF Reader app:** Extract and package all PDF viewer features built here — 6 live GPU-baked reading themes, silky Okular-style smooth dragging & 1%-precision cursor zoom, seamless continuous scrolling, dynamic shrinkable Pages sidebar, GPU `<canvas>` Wacom/stylus vector ink, and live `_annotated.pdf` saving — into a lightweight standalone desktop PDF reader (e.g., Tauri or Electron + PDF.js) that can open any PDF outside VS Code.
- [ ] **Further Pen Tool Fast-Handwriting Upgrade:** Eliminate remaining slight lag when writing very rapidly (e.g., explore OffscreenCanvas worker / WebGL stroke pipeline, corner-safe tip prediction, and fine-tuned Wacom/touchpad stylus pressure & latency profiling).
- [ ] **Partial / Segment Eraser & `Alt+Drag` Live Eraser Resize:** Revisit and polish partial stroke trimming and live `Alt+Drag` eraser sizing once the core pen/touchpad feel is finalized.

## 2. Partial Rendering & Build Performance
- [ ] **Partial document rendering (specific pages / blocks):** Add a fast workflow to compile and preview only a chosen page range, section, or highlighted block (e.g., via `\includeonly`, a scratch preview wrapper, or `standalone` sub-renders) so editing long lecture notes stays near-instant.
- [ ] **Enable `ChkTeX` linting:** Turn on `"latex-workshop.linting.chktex.enabled": true` (binary already bundled with MiKTeX) to catch subtle spacing and typography issues automatically.
- [ ] **Enable `latexindent` formatting:** Turn on `"latex-workshop.formatting.latex": "latexindent"` (already bundled with MiKTeX) for one-key `Shift+Alt+F` formatting.
- [ ] **Separate build output directory:** Configure `"latex-workshop.latex.outDir": "%DIR%/out"` to keep `.aux`, `.log`, `.fls`, and `.synctex.gz` completely out of source folders.

## 3. AI Agent Skills & Assistant Rules
- [ ] **Workspace `SKILL.md` for Antigravity & inline Gemini bot:** Create a dedicated workspace `SKILL.md` (and companion instruction file for inline Gemini) capturing personal LaTeX conventions, custom macros (`\term`, `notebox`, `\colmat`, `\coloneqq`, `\norm`, `\inner`), Hebrew RTL rules, proof style preferences, and template guidelines so AI edits always match your exact house style.

## 4. Knowledge Management & Obsidian Integration (Future)
- [ ] **Obsidian vault integration:** Once an Obsidian vault is created, design a cohesive bridge between this LaTeX workflow and Obsidian — shared math macro parity (MathJax/KaTeX), automated linking/embedding of compiled PDFs and `_annotated.pdf` notes, and clean folder sync.

## 5. Custom Fonts & Templates
- [ ] **Middle-Earth fonts in math mode (`aniron` & `elf`):**
  - Add context-aware `aniron` (`\aniron{$1}` → **Aniron**) and `elf` (`\elf{$1}` → **Elvish Ring NFI**) shortcuts to `scripts/latex-dollar-autoclose/extension.js` so they can be used as math variables, operators, or function names (auto-scaling in subscripts via `amsmath`'s `\text{\anironfont ...}` / `\text{\elvishfont ...}`).
  - Decide on the compiler strategy for `pdfLaTeX` templates (`Homework(English)-Classic`, `Summary(English)`):
    - **Option A:** Switch them to `%!LW recipe=xelatex (fast)` + `fontspec` (`Latin Modern Roman`) so `.ttf` fonts work automatically everywhere.
    - **Option B:** Keep `pdfLaTeX` as the default with an `\ifdefined\XeTeXversion ... \else ... \fi` fallback for opt-in XeLaTeX per file.
- [ ] **Enable clickable `hyperref` links:** Uncomment `\usepackage[colorlinks=true, ...]{hyperref}` across templates for clickable Tables of Contents and PDF outline bookmarks (verify `pdfescape` is installed in MiKTeX).
- [ ] **Extract a shared `.sty` package (e.g., `pazmath.sty`):** Consolidate shared math macros (`\R`, `\dd`, `\abs`, `\norm`, `\inner`, `\colmat`, `\term`, `notebox`, centered `\coloneqq`) into a single local TeX package so courses can use one clean `\usepackage{pazmath}` line instead of duplicating preambles.

## 6. Snippets & Live-Typing Speed
- [ ] **`cmat` inline snippet:** Add a `cmat` + `Tab` trigger for `\colmat{$1}{$2}` (compact inline 2-column vector matrix with vertical emphasis ticks).
- [ ] **Course-specific inline snippets:** Add triggers to `scripts/sync-snippets.py` for frequent structures like `int` (`\int_{$1}^{$2} $3 \dd $4`), `sum` (`\sum_{${1:n}=${2:1}}^{${3:\infty}} $0`), `case` (`\begin{cases}...\end{cases}`), and `ten` (`\textenglish{$1}$0` for instant English-inside-Hebrew switching).
- [ ] **Level-4 Speed Upgrade — HyperSnips V2 (`Oskar-Idland.HyperSnipsV2`):** Gilles Castel–style auto-expanding math-context snippets without pressing `Tab` (`//` → `\frac{}{}`, `sr` → `^2`, `cb` → `^3`, `RR` → `\mathbb{R}`, `=>` → `\implies`).

## 7. Cross-Platform Sharing
- [ ] **macOS / Linux installer (`scripts/install-all.sh`):** Mirror `install-all.ps1` for Bash/Zsh users on macOS (MacTeX) and Linux (TeX Live).
