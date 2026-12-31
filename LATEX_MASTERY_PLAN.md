# LaTeX + Custom Keybindings Mastery Plan

A structured, **5-Level roadmap** designed to take you from *"the environment works, now I want to fly in it"* to effortless mathematical typesetting in English and Hebrew — integrating **LaTeX fundamentals**, **your exact custom shortcuts & 22-template workflow**, **curated books**, and **the best communities & forums**.

> For the complete keybindings & snippets lookup table, see [docs/KEYBINDINGS_AND_SNIPPETS.md](docs/KEYBINDINGS_AND_SNIPPETS.md).

---

## Quick Reference: Your Unique Workflow Controls to Internalize

Keep this table visible during Levels 0–2 until every row is pure muscle memory:

| Category | Key / Trigger | What It Does (Inside `.tex`) | Outside `.tex` |
| :--- | :--- | :--- | :--- |
| **Launch & Theme** | **`Ctrl+Alt+N`** | New unsaved LaTeX tab + **22-template picker** | Works globally |
| | **`Ctrl+Alt+T`** | Toggle IDE Light/Dark (auto-switches PDF Nord Light ↔ Nord Dark) | Works globally |
| **Build & View** | **`Ctrl+S`** | Save & auto-compile (300 ms, fast single-pass or `latexmk`) | Normal save |
| | **`Ctrl+Enter`** | Manual build | Untouched |
| | **`Ctrl+Alt+V`** | Open / focus split PDF preview (2× HiDPI, 6 GPU themes) | Untouched |
| | **`Ctrl+Alt+C`** | Clean `.aux` / `.log` / `.fls` clutter | Toggles Copilot (VS Code) |
| **Navigation** | **`Alt+Enter`** | Forward SyncTeX (`.tex` → PDF, no red flash) | Untouched |
| | **`Ctrl+Click`** *(in PDF)* | Inverse SyncTeX (PDF → `.tex`) | — |
| **Wrapping** | **`Ctrl+Shift+M`** | Insert / wrap selection in inline math `$ ... $` | Untouched |
| | **`Ctrl+Alt+A`** | Insert / wrap selection in `\left\| ... \right\|` | Toggles Sidebar |
| | **`Ctrl+E`** | Wrap selection in `\begin{...}...\end{...}` | Untouched |
| | **`Ctrl+Alt+H`** | Insert `Homework(English)-Boxes` template into current file | Untouched |
| **AI Assist** | **`Ctrl+I`** | Inline AI format / send selection to chat (formatting only!) | Editor default |
| **Math Auto-Close** | **`$`** / **`$$`** | Auto-closes `$|$`, upgrades `$|$`+`$` → `$$|$$`, symmetric Backspace & clean overtype | Untouched |
| **Smart Greek (+`Tab`)** | `alp`, `bet`, `gamm`, `lam`, `phi` (`\varphi`), `thet`, `Gamm`, `Thet`, … | **Context-aware Greek (36 shortcuts):** auto-wraps in `$\lambda$` outside math, plain `\lambda` inside math | — |
| **Math Wrappers (+`Tab`)** | `pard`, `lid`, `nab`, `dcov`, `bar`, `tilde`, `mfr`, `dot`, `ddot`, `prime`, `pprime`, `norm`, `nnorm`, `inn`, `times`, `comp` | **Context-aware diff-geo, accents, norms & operators (16 shortcuts):** auto-wrapped in `$...$` outside math, bare inside math | — |
| **Inline Triggers (+`Tab`)** | `qbox`, `aln`, `frac`, `pmat`, `vmat`, `thm`, `def`, `cor`, `claim`, `prop`, `prf`, `env` | 12 fast math, theorem & proof skeletons | — |
| **Built-in Macros** | `\R \N \Z \Q \C \E \Prob`, `\eps`, `\dd`, `\grad`, `\abs{}`, `\norm{}`, `\inner{}{}`, `\pdv{}{}` | Ergonomic math shorthand | — |

---

## The 5-Level Mastery Roadmap

### Level 0 — Cockpit Fluency (Days 1–3)
**Goal:** Stop thinking about *where the buttons are*. Make your custom keybindings and the `Ctrl+Alt+N` → edit → `Ctrl+S` → `Ctrl+Alt+V` → SyncTeX loop completely automatic.

- **LaTeX Focus:**
  - Document anatomy: magic comment (`%!LW recipe=...`), preamble (`\documentclass`, `\usepackage`, `\newcommand`) vs. `\begin{document}...\end{document}`.
  - Inline math (`$ ... $`) vs. display math (`\[ ... \]`).
  - Basic superscripts/subscripts (`x_i^2`, `e^{-x^2}` — always brace multi-character scripts!), fractions (`\frac`), roots (`\sqrt`), Greek letters (`\alpha, \varphi, \varepsilon`), and operators (`\sum`, `\int`, `\lim`).
- **Keybinding & Snippet Drills (10 min/day):**
  1. **The Launch Drill (5× in a row):** Press `Ctrl+Alt+N` → pick `Homework(English)-Boxes` → edit course title → `Ctrl+S` → `Ctrl+Alt+V` → hover the PDF toolbar icon to switch themes → press `Ctrl+Alt+T` to watch Light/Dark auto-sync → `Ctrl+Alt+C`.
  2. **The Wrapping, Dollar & Smart-Greek Drill:** Type `$x^2$` using native `$` auto-close + overtype, then try `$$` → `$$|$$` + `Backspace` → `$|$`. In plain prose, type `Let lam and phi be` using `lam` + `Tab` (`$\lambda$`) and `phi` + `Tab` (`$\varphi$`), then inside `$...$` type `Gamm` + `Tab` (`\Gamma`), `thet` + `Tab` (`\theta`), and `dot` + `Tab` (`\dot{}`) — notice no duplicate `$`s! Next, select `det D_\Phi`, press **`Ctrl+Alt+A`** (`\left|...\right|`), then **`Ctrl+Shift+M`** (`$ ... $`).
  3. **The Environment Drill:** Type 3 bullet lines, select them, press **`Ctrl+E`**, type `itemize`, hit Enter.
  4. **The SyncTeX Drill:** Jump back and forth 5 times using **`Alt+Enter`** (code → PDF) and **`Ctrl+Click`** (PDF → code).
- **Primary Resources for Level 0:**
  - Interactive: [learnlatex.org](https://www.learnlatex.org/) — Complete Lessons 1–6 (~1.5 hours, live in browser).
  - Symbol Finder: [Detexify](https://detexify.kirelabs.org/classify.html) — Draw any math symbol with your mouse to get its LaTeX command immediately.
- **Level-Up Gate:** Finish **Parts (b) and (c)** of [`practice/jacobian_exercise/jacobian_exercise.tex`](practice/jacobian_exercise/jacobian_exercise.tex) using `aln`, `vmat`, `frac`, `Ctrl+Alt+A`, and `Ctrl+Shift+M` without copy-pasting from the reference solution.

---

### Level 1 — Clean Mathematical Writing & Homework Speed (Weeks 1–2)
**Goal:** Type complete university math problem sets faster and cleaner than writing by hand + scanning.

- **LaTeX Focus:**
  - **`amsmath` & `mathtools` essentials:** `align*`, `cases`, `split`, `gather*`, `\text{...}` inside math mode, `\quad` / `\qquad` spacing, `\implies`, `\iff`, `\coloneqq`.
  - **Smart delimiters:** When to use `\left( ... \right)` vs. fixed sizes `\bigl(`, `\Bigl(`, `\biggl(` (for cleaner line breaks inside `align*`, notice how the reference solution in `jacobian_exercise.tex` uses `\bigl(...\bigr)`!).
  - **Matrices & linear algebra:** `pmatrix`, `bmatrix`, `vmatrix`, `\dots` / `\cdots` / `\vdots` / `\ddots`.
  - **Lists & cross-referencing:** `enumitem` (`\begin{enumerate}[label=(\alph*)]`), `\label{eq:name}` + `\eqref{eq:name}` / `\ref{thm:name}`.
  - **Reading compiler errors:** Learn to read the *first* red error in LaTeX Workshop's Problems panel (90% of errors are: missing `}` or `$`, unescaped `_` or `%` or `&` outside math mode, or missing `\end{...}`).
- **Keybinding & Editor Fluency Drills:**
  - Master the 5 universal VS Code / Antigravity shortcuts that multiply LaTeX speed:
    - **`Alt+Up / Alt+Down`**: Move an equation line up or down inside `align*`.
    - **`Shift+Alt+Up / Down`**: Duplicate a matrix row or algebra step, then edit only what simplified!
    - **`Ctrl+D`**: Select the next occurrence of a variable name (rename `\phi` → `\varphi` across a proof in 2 seconds).
    - **`Ctrl+/`**: Comment/uncomment a broken equation while debugging a compile error.
    - **`Ctrl+Shift+K`**: Delete a line instantly.
  - Practice using **`Ctrl+I`** (AI inline formatting) *only* to convert rough prose/tables into LaTeX syntax, then verify every symbol visually in the compiled PDF.
- **Primary Resources for Level 1:**
  - Free Classic PDF: *The Not So Short Introduction to LaTeX 2ε* (`lshort`, Tobias Oetiker et al.) — Run `texdoc lshort` in your terminal and read Chapters 1–3.
  - Reference Guide: [Overleaf Learn LaTeX](https://www.overleaf.com/learn) — Especially "Mathematical expressions", "Aligning equations with `amsmath`", and "Lists".
  - Book: **Stefan Kottwitz**, *LaTeX Beginner's Guide* (2nd Edition, Packt) — Practical, example-driven.
- **Level-Up Gate:** Submit **two real homework assignments** (one English using `Homework(English)-Boxes` or `-Modern`, and one Hebrew using `Homework(Hebrew)-Boxes` or `-Modern`), using `qbox`, `aln`, and your preamble macros (`\R`, `\dd`, `\abs`, `\norm`) consistently.

---

### Level 2 — Bilingual Mastery (Hebrew RTL + English) & Structured Notes (Weeks 3–6)
**Goal:** Write multi-page lecture notes and dense 3-column exam formula sheets cleanly in both English and Hebrew without fighting RTL quirks.

- **LaTeX Focus:**
  - **Hebrew RTL mastery (`XeLaTeX` + `polyglossia`):**
    - Always wrap inline English words/acronyms in `\textenglish{...}` (e.g., `\textenglish{CLT}`, `\textenglish{SVD}`) so parentheses and periods don't flip direction.
    - Use the built-in Hebrew letter counter: `\begin{enumerate}[label=\hebletter*.]` (א, ב, ג, …).
    - Understand why `polyglossia`/`bidi` must load **last** in the preamble.
  - **Tables & structure:** `booktabs` (`\toprule`, `\midrule`, `\bottomrule` — never vertical grid lines!), `tabular`, `array`, `\tableofcontents`, `\section`, `\subsection`.
  - **Theorems & callout boxes:** Compare your `Boxes`, `FloatingCards`, `Modern`, and `Classic` lecture note templates; learn how `tcolorbox` and custom TikZ cards (`\newsavebox` + `lrbox`) work under the hood.
  - **Writing your own macros:** Turn repetitive course notation into clean `\newcommand` / `\DeclareMathOperator` definitions (e.g., `\DeclareMathOperator{\rank}{rank}`, `\DeclareMathOperator{\tr}{tr}`, `\newcommand{\seq}[1]{\{#1_n\}_{n=1}^\infty}`).
- **Keybinding & Snippet Customization Drills:**
  - Open [`scripts/sync-snippets.py`](scripts/sync-snippets.py) and **add 5 personal inline snippets** to `INLINE_SNIPPETS` for your current courses (e.g., `int` for `\int_{$1}^{$2} $3 \dd $4`, `sum` for `\sum_{${1:n}=${2:1}}^{${3:\infty}} $0`, `case` for `\begin{cases}...\end{cases}`, `ten` for `\textenglish{$1}$0` for instant Hebrew-to-English switching!), then run `python scripts/sync-snippets.py`.
  - Practice splitting a multi-lecture course into modular files with `\input{lectures/lec01.tex}`.
- **Primary Resources for Level 2:**
  - **THE Math Book:** **George Grätzer**, *More Math Into LaTeX* (5th Edition, Springer) — The gold-standard handbook for math students and researchers. Focus on Part I (Short Course) and Part II (Text & Math with `amsmath`).
  - Official Package Manuals (run directly in PowerShell via MiKTeX!):
    - `texdoc amsldoc` (`amsmath` User's Guide)
    - `texdoc mathtools` (`mathtools` enhancements)
    - `texdoc polyglossia` (Hebrew/bilingual options)
    - `texdoc tcolorbox` (custom boxes & theorem styling)
- **Level-Up Gate:**
  1. Build a **1-page (front & back) 3-column exam formula sheet** using `FormulaSheet(English)-3Col` or `FormulaSheet(Hebrew)-3Col`.
  2. Build a **10+ page multi-section lecture notes document** using `LectureNotes(English)-FloatingCards`, `LectureNotes(Hebrew)-Classic`, or `-Modern` with a working TOC, cross-referenced theorems, and at least 2 `booktabs` tables.

---

### Level 3 — Diagrams, Visual Polish & Custom Engineering (Months 2–4)
**Goal:** Draw crisp vector math figures directly in LaTeX, keep large multi-file repos spotless, and engineer your own reusable styles.

- **LaTeX Focus:**
  - **Vector math diagrams (`TikZ` & `PGFPlots`):**
    - Study the 3D surface and 2D vector-field `pgfplots` examples already built into `LectureNotes(English)-Modern.tex` and `Homework(English)-Modern.tex`.
    - Use `tikz-cd` (already pre-loaded in `Summary(English)` and `Summary(Hebrew)`) for commutative diagrams in algebra/topology/differential geometry.
    - Practical visual helpers while learning: [Mathcha.io](https://www.mathcha.io/) and [Quiver](https://q.uiver.app/) export clean TikZ code you can refine by hand.
  - **Bibliographies & presentations:** `biblatex` + `biber` for seminar papers; `beamer` (`metropolis` theme) for math talks.
  - **Workflow upgrades:**
    - Enable `chktex` linting (`"latex-workshop.linting.chktex.enabled": true`) and `latexindent` formatting (`"latex-workshop.formatting.latex": "latexindent"`, trigger with `Shift+Alt+F`).
    - Optionally isolate build clutter with `"latex-workshop.latex.outDir": "%DIR%/out"`.
    - Extract your shared math macros and box styles into a reusable `.sty` package so multiple courses share one `\usepackage{mymath}` line.
- **Primary Resources for Level 3:**
  - **Visual TikZ:** *Visual TikZ* (Jean-Pierre Casteleyn, free PDF via `texdoc visualtikz`) — The fastest visual way to learn TikZ by example.
  - **Encyclopedic Reference:** **Frank Mittelbach & Ulrike Fischer**, *The LaTeX Companion* (3rd Edition, 2023, Addison-Wesley) — Definitive modern lookup reference.
  - **Symbol Lookup:** Scott Pakin, *The Comprehensive LaTeX Symbol List* (`texdoc symbols-a4`).
- **Level-Up Gate:** Create a reusable custom `.sty` package + include 3 hand-edited TikZ / `pgfplots` figures in a real course summary or project report.

---

### Level 4 — Live Lecture Speed & Automation Mastery (Month 4+)
**Goal:** Type mathematical derivations nearly at the speed of thought (fast enough for live lectures or rapid research drafting).

- **Upgrade Your Snippet Engine:**
  - Install **HyperSnips V2** (`Oskar-Idland.HyperSnipsV2`) — brings Gilles Castel's famous UltiSnips auto-expanding math workflow into VS Code / Antigravity IDE.
  - Examples of math-context-only auto-expansions (no `Tab` needed):
    - `//` → `\frac{}{}`
    - `sr` → `^2`, `cb` → `^3`, `td` → `^{}`
    - `RR` → `\mathbb{R}`, `EE` → `\mathbb{E}`
    - `=>` → `\implies`, `!=` → `\neq`, `<=` → `\le`
    - `dm` → `\[ ... \]`
- **Inspiration & Deep Reading:**
  - **Gilles Castel**, *"How I'm able to take notes in mathematics lectures using LaTeX and Vim"* (`castel.dev/post/lecture-notes-1/` — read all 3 parts; the snippet design translates 1-to-1 to HyperSnips in VS Code).
  - **Donald E. Knuth**, *The TeXbook* — Optional deep-dive into TeX's macro expansion engine (`\expandafter`, `\makeatletter`, `\ifx`, `lrbox` — the exact primitives powering your `FloatingCards`, `3Col`, and `MiddleEarth` templates!).
- **Level-Up Gate:** Live-typeset an entire 90-minute math lecture (or transcribe a 2-page handwritten proof) in real time using math-context snippets without falling behind.

---

## Curated Books & References Summary

| Level | Title & Author | Format | Best Used For |
| :--- | :--- | :--- | :--- |
| **0** | *learnlatex.org* (LaTeX3 Project Team) | Free Interactive Web | First 2 hours: hands-on basics in browser |
| **0–1** | *The Not So Short Introduction to LaTeX 2ε* (`lshort`, Oetiker et al.) | Free PDF (`texdoc lshort`) | Concise foundational read |
| **1** | *LaTeX Beginner's Guide* (2nd ed., Stefan Kottwitz) | Book | Practical step-by-step projects & formatting |
| **1–3** | *More Math Into LaTeX* (5th ed., George Grätzer) | Book | **#1 pick for math students** (`amsmath`, proofs, structures) |
| **2–4** | *The Comprehensive LaTeX Symbol List* (Scott Pakin) | Free PDF (`texdoc symbols-a4`) | Finding rare math/logic/set-theory symbols |
| **3** | *Visual TikZ* (Jean-Pierre Casteleyn) | Free PDF (`texdoc visualtikz`) | Drawing diagrams & plots quickly by example |
| **3–4** | *The LaTeX Companion* (3rd ed., Mittelbach & Fischer, 2023) | 2-Vol Reference Book | Modern LaTeX2ε / LaTeX3 reference & custom styling |
| **4** | *Gilles Castel's Lecture Notes Blog Series* (`castel.dev`) | Free Articles | Ultra-fast snippet design for live math typing |

---

## Curated Forums, Communities & Q&A Hubs

| Community | Link / Where | Best For |
| :--- | :--- | :--- |
| **TeX – LaTeX Stack Exchange** | `tex.stackexchange.com` | **The #1 technical Q&A hub.** Almost every error, TikZ/tcolorbox trick, or `polyglossia` Hebrew bug already has an expert answer here. |
| **r/LaTeX** | `reddit.com/r/LaTeX` | Workflow setups, VS Code + LaTeX Workshop tips, HyperSnips configs, and template inspiration. |
| **LaTeX Workshop Wiki & Discussions** | `github.com/James-Yu/LaTeX-Workshop/wiki` | Editor-specific questions: build recipes, `%!LW` magic comments, SyncTeX, and PDF viewer settings. |
| **LaTeX.org Forum** | `latex.org/forum` | Friendly traditional forum great for beginner formatting questions. |
| **TeX.SE Hebrew / BiDi Tags** | `tex.stackexchange.com/questions/tagged/hebrew` & `/bidi` | Solving Hebrew RTL edge cases (`polyglossia`, `bidi`, font selection, mixed Hebrew-English punctuation). |
| **University LaTeX Communities** | University CS & Math GitHub repos & student Discord/Telegram groups | Local Hebrew/RTL course templates, exam conventions, and peer troubleshooting. |
| **CTAN & Local `texdoc`** | `ctan.org` or `texdoc <pkg>` in terminal | Official manuals for every package (`amsmath`, `enumitem`, `geometry`, `fancyhdr`, `tcolorbox`, `pgfplots`). |

> **Pro Tip for Asking Questions on TeX.SE or r/LaTeX:** Always post an **MWE (Minimal Working Example)** — a 10–20 line `.tex` file that compiles standalone and reproduces the exact bug. An MWE gets you accurate answers in minutes.

---

## Suggested Weekly Practice Rhythm (First 4 Weeks)

- **Week 1 (Level 0 → 1):** Complete `practice/jacobian_exercise/jacobian_exercise.tex` + `learnlatex.org` Lessons 1–6 + 5 min/day of keybinding drills (`Ctrl+Alt+N`, `Ctrl+Shift+M`, `Ctrl+Alt+A`, `Ctrl+E`, `Alt+Enter`, `Ctrl+Alt+T`).
- **Week 2 (Level 1):** Type 1 real homework assignment from scratch; read `lshort` Ch. 3 (Math). Keep a small cheat-list of symbols looked up via Detexify.
- **Week 3 (Level 2):** Type 1 Hebrew homework or lecture summary (`Homework(Hebrew)-Boxes` / `LectureNotes(Hebrew)-Boxes`); add 3–5 custom snippets to `scripts/sync-snippets.py` (including `ten` → `\textenglish{$1}$0`) and re-sync.
- **Week 4 (Level 2 → 3):** Build a 3-column formula sheet (`FormulaSheet(...)-3Col`) for an upcoming quiz/midterm, and explore one `pgfplots` figure in `LectureNotes(English)-Modern.tex`.
