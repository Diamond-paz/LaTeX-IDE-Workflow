# Roadmap & Deferred Improvements

This document tracks the active roadmap and optional backlog for **LaTeX-IDE-Workflow** and its companion **Zournal++** desktop workflow. Completed core features stay stable on separate branches while remaining polish is tackled incrementally.

---

## 1. Primary Focus — Zournal++ & Native VS Code Integration

- [x] **One-click "Open in Zournal++" & shared `.xopp` live sync:** Added the **Open in Zournal++** toolbar button inside **LaTeX Workshop PDF Reader**, unified both tools on `<doc>.xopp` + clean white `<doc>_annotated.pdf`, and added hybrid debounced `.xopp` live refresh (`F5` + idle focus-in reload in Zournal++, live `<canvas>` overlay push in VS Code).
- [ ] **Zournal++ ongoing stability & stylus polish (Primary):** Continue refining Windows pen-tablet ergonomics, kinetic panning/zoom tuning, dark-chrome edge cases, and deferred UI improvements inside the standalone **Zournal++** fork (`feat/zournal-workflow`).
- [ ] **Native VS Code ↔ Zournal++ auto-open on compile:** Optionally configure LaTeX Workshop to open compiled PDFs directly in **Zournal++** and refresh the existing tab seamlessly on every build without locking PDFs on Windows.

### Deferred Zournal++ Feature Backlog

- [ ] **`.xopp` file-association icon:** Decide whether `.xopp` files on Windows should display the new **Zournal++** icon or keep the classic Xournal++ icon.
- [ ] **Dynamically sized Eraser tool:** Add live dynamic eraser sizing (e.g., pressure-adaptive or drag-resizable eraser radius).
- [ ] **PDF content selection & copy tool:** Copy a region of the PDF itself (formulas, figures, text) and paste it onto an inserted page. This is separate from selecting strokes. Copying plain text works already with the **Select PDF Text** tools; what is missing is the region as an image or vector graphic.
- [ ] **Expandable color sidebar with full theme remapping:** Let the sidebar expand to more colors than the four core slots (black, red, blue, yellow) and remap all of them, and the strokes drawn with them, with the active theme. The four core slots follow the theme already.

---

## 2. Zournal PDF Studio (Experimental / Deprecated for Now)

> Kept isolated on the separate `feat/track3-pdf-studio-editor` branch as an experimental VS Code Custom Editor prototype. Active feature development focuses on **Zournal++** and **LaTeX Workshop PDF Reader** instead.

- [ ] **Slow startup / long open time:** Optimize initial webview boot, `pdfjs-dist` worker startup, and large PDF opening latency.
- [ ] **Titlebar theme icons visual leak / clipping:** Fix toolbar/titlebar theme swatch icons clipping or bleeding past container bounds.
- [ ] **Default Highlighter color should be yellow:** Update the default Highlighter color to yellow (already applied as the global default across **Zournal++** and **LaTeX Workshop PDF Reader**).
- [ ] **Hand-mode inverse SyncTeX (`Alt+Left Click`):** Support `Alt+Left Click` on PDF text in Hand mode to jump back to the corresponding `.tex` line, matching **LaTeX Workshop PDF Reader**.

---

## 3. LaTeX Workshop PDF Reader Polish

- [ ] **Eraser tool shape:** Offer the eraser cursor shapes of **Zournal++** (round and square) in the reader as well. The cursor is always round here.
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
