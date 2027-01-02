# Complete Keybindings & Snippets Reference

Every keyboard shortcut, `when`-clause isolation rule, tab-trigger snippet, and template macro in this environment.

---

## 1. Global Shortcuts (Active Everywhere in VS Code & Antigravity IDE)

| Shortcut | Command | Purpose |
| :--- | :--- | :--- |
| **`Ctrl+Alt+N`** | `paz-local.newFromTemplate` | Open the categorized **27-template QuickPick** (strictly separated from in-document snippets). Pressing `Esc` leaves zero stray tabs; `Ctrl+S` saves into any folder. |
| **`Ctrl+Alt+T`** | `workbench.action.toggleLightDarkThemes` | Toggle IDE Light/Dark theme (`Better Selenized Light` ↔ `Catppuccin Macchiato`). The PDF viewer detects this automatically and switches between **Nord Light** and **Nord Dark**. |
| **`Ctrl+Alt+A`** | `workbench.action.toggleSidebarVisibility` | Toggle the Explorer sidebar everywhere (including inside `.tex` files; `Ctrl+B` is unbound). |
| **`Ctrl+Alt+G`** | `antigravity.toggleChatFocus` (`"focus"`) | Open and focus the Antigravity chat panel everywhere (including inside `.tex` files). |
| **`Ctrl+Shift+A`** | `workbench.action.toggleActivityBarVisibility` | Toggle the Activity Bar for distraction-free writing. |
| **`F11`** *(floating window)* | `paz-local.enterFullScreenCompact` / `exitFullScreenCompact` | Toggle **both** Windows-taskbar-hiding Full Screen (with title bar hidden via `window.customTitleBarVisibility: "windowed"`) and Compact Mode simultaneously in popped-out PDF windows. |
| **`Esc`** *(in full screen)* | From the bundled extension, no entry needed | Leave the full screen of `F11`, in the main window and in popped-out windows, wherever the keyboard is: PDF Reader, text, file list, search, panels, previews. An open menu, dialog, suggestion or search, a selection, or a stroke in progress comes first; the next `Esc` then leaves full screen. In a chat press it twice. In the terminal use `F11`. |

---

## 2. Isolated "LaTeX Mode" Shortcuts (Active ONLY Inside `.tex` Files)

All entries below are placed at the **bottom** of `keybindings.json` and gated by `"when": "editorTextFocus && editorLangId == latex"`, so they never interfere with Python, Java, Markdown, or global UI shortcuts.

| Shortcut | Action Inside `.tex` | Command / Snippet | Outside `.tex` |
| :--- | :--- | :--- | :--- |
| **`Ctrl+S`** | Save & auto-compile (300 ms debounce + auto SyncTeX) | Built-in Save + `autoBuild.run: "onSave"` | Normal save |
| **`Ctrl+Enter`** | Manual build (active recipe) | `latex-workshop.build` | Untouched |
| **`Ctrl+Alt+V`** | Open / focus split PDF preview | `latex-workshop.view` | Untouched |
| **`Alt+Enter`** | Forward SyncTeX (`.tex` cursor → PDF line) in the viewers that are open: PDF Reader, Zournal++ or both. It does not open a viewer | `paz-local.synctexForward` | Untouched |
| **`Alt+Click`** *(in PDF)* | Inverse SyncTeX (PDF equation → `.tex` line) | PDF Reader and Zournal++ | — |
| **`Ctrl+Alt+C`** | Clean aux clutter (`.aux`, `.log`, `.fls`, `.fdb_latexmk`, …) | `latex-workshop.clean` | Toggles Copilot (VS Code) |
| **`Ctrl+E`** | Wrap selection in `\begin{...}...\end{...}` | `latex-workshop.wrap-env` | Untouched |
| **`Ctrl+Shift+M`** | Insert or wrap selection in inline math `$ ... $` | `\$ ${1:${TM_SELECTED_TEXT}} \$$0` | Untouched |
| **`Ctrl+Alt+H`** | Insert `Homework(English)-FloatingCards` template into current `.tex` | `paz-local.insertTemplate` (`Homework(English)-FloatingCards`) | Untouched |
| **`Tab`** *(inside delimiters)* | Step linearly forward across the next delimiter boundary (`$`, `$$`, `\(`, `\)`, `\[`, `\]`, `()`, `{}`, `[]`, `\{...\}`, `\left...\right`, `\bigl...\bigr`, `\langle...\rangle`), skipping `[ \t]` between adjacent delimiters | `paz-local.tabOutDelimiter` (normal `Tab` outside delimited regions or on leading indentation) | Untouched |
| **`Shift+Tab`** *(inside delimiters)* | Step linearly backward across the previous delimiter boundary (exact inverse of `Tab`) | `paz-local.shiftTabInDelimiter` (normal outdent outside delimited regions or on leading indentation) | Untouched |
| **`Ctrl+I`** *(Antigravity IDE)* | Send selected `.tex` snippet (or whole file if no selection) to AI chat | `antigravity.insertSnippet` / `antigravity.addFileToChat` | Editor default |
| **`Ctrl+I`** *(VS Code)* | Inline Copilot Chat (use for syntax formatting only!) | VS Code Copilot built-in | Editor default |

---

## 3. Smart `$` & `$$` Auto-Closing (`paz-local.latex-dollar-autoclose`)

Active exclusively inside `.tex` files (`onLanguage:latex` + patched `latex-language-configuration.json` + `"editor.autoClosingOvertype": "always"`):

| Action | Result (`|` = cursor) | Notes |
| :--- | :--- | :--- |
| Type `$` | `$|$` (or single `$` if an unmatched lone `$` exists on left or right!) | Smart parity check prevents `$$`/`$$$$` when closing a half-deleted pair |
| Type a 2nd `$` immediately at `$|$` | `$$|$$` | Local extension atomically upgrades to display math |
| Press `Backspace` at `$$|$$` | `$|$` | Symmetrically removes one `$` from each side |
| Type `x^2` then `$` inside `$x^2|$` | `$x^2$|` | Cleanly overtypes closing `$` without doubling |
| Type `x^2` then `$$` inside `$$x^2|$$` | `$$x^2$$|` | Cleanly overtypes both closing `$`s |
| Select text and press `$` | `$selected$` | Surrounding pair wraps selection |
| Type `\$` | `\$|` | Escaped literal dollar never triggers auto-close |

---

## 3b. Context-Aware Greek Letters & Math Wrappers (`prefix` + `Tab` inside `.tex`)

Provided dynamically by `paz-local.latex-dollar-autoclose` **v1.5.2** ([`extension.js`](../scripts/latex-dollar-autoclose/extension.js)):
- **Outside math mode** (normal prose or `\text{...}`): automatically wraps in dollar signs — e.g., `lam` → `$\lambda$`, `phi` → `$\varphi$`, `Gamm` → `$\Gamma$`.
- **Inside math mode** (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, `equation`, `align*`, `cases`, `pmatrix`, …): inserts the bare LaTeX command — e.g., `lam` → `\lambda`, `phi` → `\varphi`, `Gamm` → `\Gamma`.
- **Naming rule:** First 3 letters (4 letters for `gamm`/`Gamm` and `thet`/`Thet`; full 2 letters for `mu`, `nu`, `xi`, `pi`); capitalize the first letter for uppercase Greek. Lowercase `phi` expands to `\varphi` (`vphi` → `\phi`); `eps` expands to `\varepsilon` (`veps` → `\epsilon`).
- **Live `$$...$$` Math Preview:** [`scripts/patch-math-preview.py`](../scripts/patch-math-preview.py) patches LaTeX Workshop's `find.js` so hover/panel Math Preview renders `$$...$$` display blocks identically to `\[...\]`.

| Lowercase | Command | Lowercase | Command | Lowercase | Command | Uppercase | Command |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `alp` | `\alpha` | `iot` | `\iota` | `sig` | `\sigma` | `Gamm` | `\Gamma` |
| `bet` | `\beta` | `kapp` | `\kappa` | `tau` | `\tau` | `Del` | `\Delta` |
| `gamm` | `\gamma` | `lam` | `\lambda` | `ups` | `\upsilon` | **`Thet`** | `\Theta` |
| `del` | `\delta` | `mu` | `\mu` | **`phi`** | **`\varphi`** | `Lam` | `\Lambda` |
| `eps` | `\varepsilon` | `nu` | `\nu` | `vphi` | `\phi` | `Xi` / `Pi` | `\Xi` / `\Pi` |
| `veps` | `\epsilon` | `xi` | `\xi` | `chi` | `\chi` | `Sig` / `Ups` | `\Sigma` / `\Upsilon` |
| `zet` | `\zeta` | `pi` | `\pi` | `psi` | `\psi` | `Phi` / `Psi` | `\Phi` / `\Psi` |
| `eta` / **`thet`** | `\eta` / `\theta` | `rho` | `\rho` | `ome` | `\omega` | `Ome` | `\Omega` |

### Context-Aware Math, Set, Relation, Derivative & Blackboard-Bold Shortcuts (56 Total)

| Prefix | Outside Math Mode | Inside Math Mode | Cursor Flow |
| :--- | :--- | :--- | :--- |
| **`dot`** | `$\dot{$1}$` | `\dot{$1}` | Lands inside `{}` → `Tab` exits |
| **`ddot`** | `$\ddot{$1}$` | `\ddot{$1}` | Lands inside `{}` → `Tab` exits |
| **`prime`** | `${$1}'$` | `{$1}'` | Lands inside `{}` → `Tab` exits |
| **`pprime`** | `${$1}''$` | `{$1}''` | Lands inside `{}` → `Tab` exits |
| **`bar`** | `$\overline{$1}$` | `\overline{$1}` | Dynamic width over 1+ chars → `Tab` exits |
| **`tilde`** | `$\widetilde{$1}$` | `\widetilde{$1}` | Dynamic width over 1+ chars → `Tab` exits |
| **`mfr`** | `$\mathfrak{$1}$` | `\mathfrak{$1}` | Gothic / Fraktur math font (e.g. `\mathfrak{g}`) |
| **`pard`** | `$\frac{\partial $1}{\partial $2}$` | `\frac{\partial $1}{\partial $2}` | `$1` top → `$2` bottom → `Tab` exits |
| **`lid`** | `$\mathcal{L}_{$1}$` | `\mathcal{L}_{$1}` | Lie derivative subscript → `Tab` exits |
| **`nab`** | `$\nabla$` | `\nabla` | Inserts nabla / gradient operator |
| **`dcov`** | `$\nabla_{$1} $2$` | `\nabla_{$1} $2` | Covariant derivative: `$1` direction → `$2` field |
| **`abs`** | `$\abs{$1}$` | `\abs{$1}` | Lands inside `{}` → `Tab` exits |
| **`abss`** | `$\abs{$1}_{$2}$` | `\abs{$1}_{$2}` | `$1` arg → `$2` subscript → `Tab` exits |
| **`norm`** | `$\norm{$1}$` | `\norm{$1}` | Lands inside `{}` → `Tab` exits |
| **`nnorm`** | `$\left\|\mkern-2mu\left\|\mkern-2mu\left\|$1\right\|\mkern-2mu\right\|\mkern-2mu\right\|$` | `\left\|\mkern-2mu\left\|\mkern-2mu\left\|$1\right\|\mkern-2mu\right\|\mkern-2mu\right\|` | Lands inside `\|\|\|...\|\|\|` → `Tab` exits |
| **`inn`** | `$\inner{$1}{$2}$` | `\inner{$1}{$2}` | `$1` arg 1 → `$2` arg 2 → `Tab` exits |
| **`times`** | `$\!\cdot\!$` | `\!\cdot\!` | Inserts tight dot product operator |
| **`comp`** | `$\!\circ\!$` | `\!\circ\!` | Inserts tight composition operator |
| **`RR`** | `$\mathbb{R}$` | `\mathbb{R}` | Real numbers $\mathbb{R}$ |
| **`NN`** | `$\mathbb{N}$` | `\mathbb{N}` | Natural numbers $\mathbb{N}$ |
| **`FF`** | `$\mathbb{F}$` | `\mathbb{F}` | Field $\mathbb{F}$ |
| **`PP`** | `$\mathbb{P}$` | `\mathbb{P}` | Probability measure $\mathbb{P}$ |
| **`EE`** | `$\mathbb{E}$` | `\mathbb{E}` | Expectation / mean $\mathbb{E}$ |
| **`min`** / **`Min`** | `$\min$` / `$\min_{} $` | `\min` / `\min_{${1}} ${2}$0` | Minimum operator / indexed minimum |
| **`max`** / **`Max`** | `$\max$` / `$\max_{} $` | `\max` / `\max_{${1}} ${2}$0` | Maximum operator / indexed maximum |
| **`int`** / **`Int`** | `$\int f(x) \, dx$` / `$\int_a^b f(x) \, dx$` | `\int ${1:f(x)} \, d${2:x}$0` / `\int_{${1:a}}^{${2:b}} ${3:f(x)} \, d${4:x}$0` | Indefinite / definite integral |
| **`<=`** / **`>=`** | `$\leq$` / `$\geq$` | `\leq` / `\geq` | Standard inequalities |
| **`prec`** / **`succ`** | `$\prec$` / `$\succ$` | `\prec` / `\succ` | Precedes / succeeds |
| **`preceq`** / **`succeq`** | `$\preccurlyeq$` / `$\succcurlyeq$` | `\preccurlyeq` / `\succcurlyeq` | Curly precedes / succeeds or equal |
| **`set`** | `$\{ $1 \}$` | `\{ $1 \}` | Set braces with cursor inside |
| **`member`** / **`!member`** | `$\in$` / `$\notin$` | `\in` / `\notin` | Set membership / non-membership |
| **`sub`** / **`subeq`** | `$\subset$` / `$\subseteq$` | `\subset` / `\subseteq` | Subset / subset or equal |
| **`Emb`** | `$\hookrightarrow$` | `\hookrightarrow` | Embedding / inclusion arrow |
| **`deg`** | `$\deg_{$1}{$2}$` | `\deg_{$1}{$2}` | Degree with subscript and argument stops |
| **`union`** / **`Union`** *(or `cup` / `Cup`)* | `$\cup$` / `$\bigcup_{i \in I} A_i$` | `\cup` / `\bigcup_{${1:i} \in ${2:I}} ${3:A}_{$1}$0` | Binary / indexed union (mirrored `$1` index) |
| **`cap`** / **`Cap`** | `$\cap$` / `$\bigcap_{i \in I} A_i$` | `\cap` / `\bigcap_{${1:i} \in ${2:I}} ${3:A}_{$1}$0` | Binary / indexed intersection (mirrored `$1` index) |
| **`sunion`** / **`Sunion`** *(or `scup` / `Scup`)* | `$\sqcup$` / `$\bigsqcup_{i \in I} A_i$` | `\sqcup` / `\bigsqcup_{${1:i} \in ${2:I}} ${3:A}_{$1}$0` | Square union / disjoint join |
| **`scap`** / **`Scap`** | `$\sqcap$` / `$\bigsqcap_{i \in I} A_i$` | `\sqcap` / `\bigsqcap_{${1:i} \in ${2:I}} ${3:A}_{$1}$0` | Square intersection (`\bigsqcap` requires `stmaryrd` or `unicode-math`) |
| **`punion`** / **`Punion`** | `$\uplus$` / `$\biguplus_{i \in I} A_i$` | `\uplus` / `\biguplus_{${1:i} \in ${2:I}} ${3:A}_{$1}$0` | Plus-union / multiset disjoint union |

---

## 4. Inline Math & Structure Snippets (`prefix` + `Tab` inside `.tex`)

Defined in [`scripts/sync-snippets.py`](../scripts/sync-snippets.py) (21 triggers total) and synced automatically into `snippets/latex.json` (zero file templates leaked here!):

| Prefix | Expands To | Tabstops |
| :--- | :--- | :--- |
| `qbox` | `\begin{question} ... \end{question}` + `\begin{solution} ... \end{solution}` | `$1` question → `$0` solution |
| `aln` | Unnumbered `\begin{align*} $1 &= $2 \\ &= $0 \end{align*}` | `$1` LHS → `$2` step 1 → `$0` step 2 |
| `frac` | `\frac{$1}{$2}$0` | `$1` numerator → `$2` denominator → `$0` exit |
| `pmat` | 2×2 `\begin{pmatrix} $1 & $2 \\ $3 & $4 \end{pmatrix}$0` | 4 matrix entries → `$0` exit |
| `vmat` | 2×2 `\begin{vmatrix} $1 & $2 \\ $3 & $4 \end{vmatrix}$0` | 4 determinant entries → `$0` exit |
| `env` | Generic `\begin{${1:environment}} $0 \end{${1:environment}}` | Mirrors `$1` in both `\begin` and `\end` |
| `thm` | `\begin{theorem} $0 \end{theorem}` | Cursor inside theorem |
| `def` | `\begin{definition} $0 \end{definition}` | Cursor inside definition |
| `cor` | `\begin{corollary} $0 \end{corollary}` | Cursor inside corollary |
| `claim` | `\begin{claim} $0 \end{claim}` | Cursor inside claim |
| `prop` | `\begin{proposition} $0 \end{proposition}` | Cursor inside proposition |
| `prf` | `\begin{proof} $0 \end{proof}` | Cursor inside proof |
| `question` | `\begin{question} $0 \end{question}` | Cursor inside question |
| `solution` | `\begin{solution} $0 \end{solution}` | Cursor inside solution |
| `wlog` / `Wlog` | `w.l.o.g` / `Without loss of generality` | Instant text expansion |
| `Gold` / `elf` / `gelf` | `\gold{$1}` / `\textit{$1}` / `\gold{\textit{$1}}` | Style highlight wrappers |
| `underline` / `term` | `\underline{$1}` / `\term{$1}` | Underline / term highlight wrappers |

---

## 5. Shared LaTeX Macros & Environments Pre-Loaded in Templates

Most templates pre-define these ergonomic math shortcuts in their preamble:

| Macro | Expansion | Example Usage |
| :--- | :--- | :--- |
| `\R`, `\N`, `\Z`, `\Q`, `\C` | `\mathbb{R}`, `\mathbb{N}`, `\mathbb{Z}`, `\mathbb{Q}`, `\mathbb{C}` | `$f : \R^n \to \C$` |
| `\E`, `\Prob`, `\Var`, `\Cov` | `\mathbb{E}`, `\mathbb{P}`, `\operatorname{Var}`, `\operatorname{Cov}` | `$\E[X] = \mu$` |
| `\eps` | `\varepsilon` | `$\forall \eps > 0$` |
| `\dd` | `\,\mathrm{d}` | `$\int_0^1 f(x)\dd x$` |
| `\abs{x}` | `\left\|x\right\|` | `$\abs{\det D_\Phi}$` |
| `\norm{v}` | `\left\|v\right\|` (double bars) | `$\norm{x - y}_2$` |
| `\inner{u}{v}` | `\left\langle u, v \right\rangle` | `$\inner{u}{v} = 0$` |
| `\pdv{f}{x}` | `\frac{\partial f}{\partial x}` | `$\pdv{\Phi}{r}$` |
| `\grad` | `\nabla` | `$\grad f(x)$` |
| `\hebletter` *(Hebrew templates)* | Custom Hebrew counter `א, ב, ג, ..., י` | `\begin{enumerate}[label=\hebletter*.]` |
| `\term{...}` *(All HW, LectureNotes & Summary)* | Palette-matched term highlight (`noteblue`, `modernBlue`, `violet!65!black` in Boxes LN, `\gold` in Middle-Earth) | `An \term{open ball} around $x$` |
| `\begin{notebox}...\end{notebox}` *(All HW, LectureNotes & Summary)* | Style-matched highlight card (`\fbox`, `hw@card`/`tab@card`, Modern accent-bar TikZ card, `tcolorbox`, or gold-stroked Middle-Earth card) | `\begin{notebox}...\end{notebox}` |
| `\coloneqq` *(All HW, LectureNotes & Summary)* | Vertically centered `:=` aligned with `=` bars | `$B(x,r) \coloneqq \{...\}$` |
| `\colmat{u}{v}` *(All HW, LectureNotes & Summary)* | Compact inline 2-column vector matrix with vertical emphasis ticks | `$\kappa(t) = \det\colmat{v(t)}{\dot{v}(t)}$` |
| `\gold{...}` *(Middle-Earth)* | Rune-gold highlight (`#8C6D3F`) | `\gold{\textit{One Ring}}` |

---

## 6. Internal PDF Viewer Shortcuts & Wacom Ink Controls

Hovering over any PDF viewer button displays its name and shortcut:

| Shortcut / Action | Behavior |
| :--- | :--- |
| **`X`** | Toggle the dynamic, shrinkable left **Pages Sidebar** |
| **`C`** / **`B`** | Next **color** (black, red, blue, yellow) / next **brush size** of the current tool |
| **`T`** / **`Shift+T`** | Cycle **PDF Reading Theme** forward / backward (6 GPU themes) |
| **`P`** / **`L`** / **`E`** | Open vertical **Pen Menu** on **Pen / Highlighter / Eraser** and immediately focus Brushes — use **Arrow keys** to pick brush, color, or tool; press the same key again or **`Esc`** to close menu & stay in tool |
| **Pen & Highlighter Engine** | Pooled GPU `<canvas>` ink engine with `getCoalescedEvents()` sub-frame capture & velocity-adaptive smoothing (mouse + Wacom stylus ready); Highlighter sizes: **Small** (subscripts), **Medium** (body text), **Large** (headlines) |
| **Eraser (`E`)** | Whole-stroke eraser with a round cursor in the colors of the theme, sized by the 3 brush presets |
| **Hold `Shift`** *(while drawing)* | Draw a clean **straight line** between start and end points |
| **Hold `Space`** | **Zero-delay** temporary **Hand Tool** drag (locks out pen immediately on keydown; releasing returns instantaneously to Pen / Highlighter / Eraser) |
| **Hand Drag** | Zero-deadzone RAF-coalesced smooth dragging tuned to 105% responsiveness with smooth velocity glide |
| **`H`** / **`S`** | Exit Paint Mode → **Hand Tool** / **Text Selection Tool** |
| **Autosave / `Ctrl+S`** | Event-driven autosave flushes `<doc>.ink.json` + `<doc>_annotated.pdf` **800 ms** after you pause writing (`Ctrl+S` forces an instant save) |
| **`M`** | Toggle **Seamless Continuous Scrolling** (attaches pages with no seam in No Spreads, Odd Spreads, and Even Spreads) |
| **`V`** | Cycle **Spreads Mode** (`No Spreads` → `Odd Spreads` → `Even Spreads`) |
| **`W`** | Toggle **Fit Width ↔ Fit Page** |
| **`Space` / `Backspace`** | Fast smooth short scroll down / up (`Shift+Space` also scrolls up); **`PageDown` / `PageUp`** = larger smooth step (`Left`/`Right` arrows unchanged) |
| **`Ctrl+Wheel`** / **Middle-Drag** | Smooth 1%-precision cursor-anchored zoom (single middle-click is a no-op; no autoscroll compass) |

---

## 7. High-Leverage Standard Editor Shortcuts for LaTeX

Pair your custom bindings with these built-in VS Code / Antigravity IDE shortcuts:

| Shortcut | Action | LaTeX Superpower |
| :--- | :--- | :--- |
| **`Alt+Up / Down`** | Move current line up/down | Reorder steps inside `align*` or matrix rows |
| **`Shift+Alt+Up / Down`** | Duplicate line up/down | Copy an algebra step and tweak only the simplified term |
| **`Ctrl+D`** | Select next matching token | Rename `\phi` → `\varphi` across a whole proof in 2 seconds |
| **`Ctrl+/`** | Toggle `%` comment | Quickly isolate a broken equation when debugging |
| **`Ctrl+Shift+K`** | Delete line | Wipe a stray line without selecting |
| **`Shift+Alt+F`** | Format document | Auto-indent (once `latexindent` is enabled) |
