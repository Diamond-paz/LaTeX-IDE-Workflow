# Optional To-Do & Future Ideas Roadmap

A living backlog of optional upgrades, experiments, and workflow ideas that came up while building this environment — intentionally deferred until needed so the daily setup stays fast and clean.

---

## 1. Custom Fonts & Typography
- [ ] **Middle-Earth fonts in math mode (`aniron` & `elf`):**
  - Add context-aware `aniron` (`\aniron{$1}` → **Aniron**) and `elf` (`\elf{$1}` → **Elvish Ring NFI**) shortcuts to `scripts/latex-dollar-autoclose/extension.js` so they can be used as math variables, operators, or function names (auto-scaling in subscripts via `amsmath`'s `\text{\anironfont ...}` / `\text{\elvishfont ...}`).
  - Decide on the compiler strategy for `pdfLaTeX` templates (`Homework(English)-Classic`, `Summary(English)`):
    - **Option A:** Switch them to `%!LW recipe=xelatex (fast)` + `fontspec` (`Latin Modern Roman`) so `.ttf` fonts work automatically everywhere.
    - **Option B:** Keep `pdfLaTeX` as the default with an `\ifdefined\XeTeXversion ... \else ... \fi` fallback for opt-in XeLaTeX per file.

## 2. Templates & Reusable Styles
- [ ] **Propagate Summary / Classic upgrades across remaining templates:** Optionally bring `\term{}` (`noteblue`), `notebox`, centered `\coloneqq`, `tikz-cd`, and `\colmat` into `Homework-Boxes`, `Homework-Modern`, and `LectureNotes` templates.
- [ ] **Enable clickable `hyperref` links:** Uncomment `\usepackage[colorlinks=true, ...]{hyperref}` across templates for clickable Tables of Contents and PDF outline bookmarks (verify `pdfescape` is installed in MiKTeX).
- [ ] **Extract a shared `.sty` package (e.g., `pazmath.sty`):** Consolidate shared math macros (`\R`, `\dd`, `\abs`, `\norm`, `\inner`, `\colmat`, `\term`, `notebox`, centered `\coloneqq`) into a single local TeX package so courses can use one clean `\usepackage{pazmath}` line instead of duplicating preambles.

## 3. Snippets & Live-Typing Speed
- [ ] **`cmat` inline snippet:** Add a `cmat` + `Tab` trigger for `\colmat{$1}{$2}` (compact inline 2-column vector matrix with vertical emphasis ticks).
- [ ] **Course-specific inline snippets:** Add triggers to `scripts/sync-snippets.py` for frequent structures like `int` (`\int_{$1}^{$2} $3 \dd $4`), `sum` (`\sum_{${1:n}=${2:1}}^{${3:\infty}} $0`), `case` (`\begin{cases}...\end{cases}`), and `ten` (`\textenglish{$1}$0` for instant English-inside-Hebrew switching).
- [ ] **Level-4 Speed Upgrade — HyperSnips V2 (`Oskar-Idland.HyperSnipsV2`):** Gilles Castel–style auto-expanding math-context snippets without pressing `Tab` (`//` → `\frac{}{}`, `sr` → `^2`, `cb` → `^3`, `RR` → `\mathbb{R}`, `=>` → `\implies`).

## 4. Build Hygiene, Linting & Formatting
- [ ] **Enable `ChkTeX` linting:** Turn on `"latex-workshop.linting.chktex.enabled": true` (binary already bundled with MiKTeX) to catch subtle spacing and typography issues automatically.
- [ ] **Enable `latexindent` formatting:** Turn on `"latex-workshop.formatting.latex": "latexindent"` (already bundled with MiKTeX) for one-key `Shift+Alt+F` formatting.
- [ ] **Separate build output directory:** Configure `"latex-workshop.latex.outDir": "%DIR%/out"` to keep `.aux`, `.log`, `.fls`, and `.synctex.gz` completely out of source folders.

## 5. Installer & Cross-Platform Sharing
- [ ] **Interactive personalization in `install-all.ps1`:** Prompt new users for their English name, Hebrew name, and email on first run to generate `config/user.local.json` automatically before running `sync-snippets.py`.
- [ ] **macOS / Linux installer (`scripts/install-all.sh`):** Mirror `install-all.ps1` for Bash/Zsh users on macOS (MacTeX) and Linux (TeX Live).
