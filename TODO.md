# Roadmap & Deferred Improvements

This document tracks the active roadmap and optional backlog for **LaTeX-IDE-Workflow** and its companion **Zournal++** desktop workflow. Completed core features stay stable on separate branches while remaining polish is tackled incrementally.

---

## 1. Primary Focus — Zournal++ & Native VS Code Integration

- [ ] **Zournal++ ongoing stability & stylus polish (Primary):** Continue refining Windows pen-tablet ergonomics, kinetic panning/zoom tuning, dark-chrome edge cases, and deferred UI improvements inside the standalone **Zournal++** fork (`feat/zournal-workflow`).
- [ ] **Native VS Code ↔ Zournal++ auto-open & auto-reload:** Enable VS Code / LaTeX Workshop to open compiled PDFs directly inside **Zournal++** and automatically refresh/reload the open document inside Zournal++ every time LaTeX finishes compiling — reusing the existing tab and preserving active `.xopp` annotations without locking the PDF on Windows.
- [ ] **Zournal PDF Studio (Experimental / Low Priority):** Kept isolated on `feat/track3-pdf-studio-editor` as an experimental VS Code Custom Editor prototype. Active feature work prioritizes **Zournal++** and native VS Code ↔ Zournal++ integration rather than duplicating native ink capabilities inside a webview.

---

## 2. LaTeX Workshop PDF Reader Polish

- [ ] **Pen handwriting & partial-eraser refinements:** Further reduce rapid-writing micro-jitter in `doq-ink.js` and optionally revisit partial segment erasing and live `Alt+Drag` eraser resizing.
- [ ] **Auto-heal verification across extension updates:** Keep the startup guard and re-install scripts resilient whenever `james-yu.latex-workshop` ships upstream viewer updates.

---

## 3. Partial Rendering & LaTeX Build Performance

- [ ] **Partial document rendering (specific pages / blocks):** Add a fast workflow to compile and preview only a chosen page range, section, or highlighted block (via `\includeonly`, a scratch wrapper, or `standalone` sub-renders) for long lecture notes.
- [ ] **Enable `ChkTeX` linting:** Turn on `"latex-workshop.linting.chktex.enabled": true` (bundled with MiKTeX) to catch subtle math spacing and typography issues automatically.
- [ ] **Enable `latexindent` formatting:** Turn on `"latex-workshop.formatting.latex": "latexindent"` for one-key `Shift+Alt+F` formatting.
- [ ] **Separate build output directory:** Optional `"latex-workshop.latex.outDir": "%DIR%/out"` to keep `.aux`, `.log`, `.fls`, and `.synctex.gz` out of source folders.

---

## 4. Knowledge Management & Assistant Conventions

- [ ] **Workspace LaTeX style guide / skill:** Document house-style math macros (`\term`, `notebox`, `\colmat`, `\coloneqq`, `\norm`, `\inner`), Hebrew RTL rules, and proof formatting conventions for consistent AI-assisted editing.
- [ ] **Obsidian vault integration (Future):** Share math macro parity (MathJax/KaTeX) and clean folder links between compiled PDFs, `.xopp` notes, and `_annotated.pdf` exports.

---

## 5. Custom Fonts, Templates & Typing Speed

- [ ] **Middle-Earth fonts in math mode (`aniron` & `elf`):** Add context-aware `aniron` and `elf` wrappers in `scripts/latex-dollar-autoclose/extension.js` for inline math symbols.
- [ ] **Clickable `hyperref` links:** Enable `\usepackage[colorlinks=true, ...]{hyperref}` across templates for clickable Tables of Contents and PDF bookmarks.
- [ ] **Shared local `.sty` package:** Consolidate repeated preamble macros (`\R`, `\dd`, `\abs`, `\norm`, `\inner`, `\colmat`, `\term`, `notebox`, centered `\coloneqq`) into a single reusable local TeX package.
- [ ] **Additional course snippets & HyperSnips V2:** Add `cmat`, `int`, `sum`, `case`, `ten` inline snippets to `scripts/sync-snippets.py` and optionally explore `Oskar-Idland.HyperSnipsV2` for auto-expanding math triggers.
- [ ] **macOS / Linux installer (`scripts/install-all.sh`):** Mirror `scripts/install-all.ps1` for Bash/Zsh users on macOS (MacTeX) and Linux (TeX Live).
