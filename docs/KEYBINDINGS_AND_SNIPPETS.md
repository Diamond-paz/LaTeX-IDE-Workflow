# Complete Keybindings & Snippets Reference

Every keyboard shortcut, `when`-clause isolation rule, tab-trigger snippet, and template macro in this environment.

---

## 1. Global Shortcuts (Active Everywhere in VS Code & Antigravity IDE)

| Shortcut | Command | Purpose |
| :--- | :--- | :--- |
| **`Ctrl+Alt+N`** | `runCommands` (`newUntitledFile` `latex` + `populateFileFromSnippet`) | Open a brand-new **unsaved** `.tex` tab and immediately pop open the **21-template picker**. Pressing `Ctrl+S` opens Save As into any subject folder and compiles automatically. |
| **`Ctrl+Alt+T`** | `workbench.action.toggleLightDarkThemes` | Toggle IDE Light/Dark theme (`Better Selenized Light` ↔ `Catppuccin Macchiato`). The PDF viewer detects this automatically and switches between **Nord Light** and **Nord Dark**. |
| **`Ctrl+Alt+A`** | `workbench.action.toggleSidebarVisibility` | Toggle the Explorer sidebar (outside `.tex` files; `Ctrl+B` is unbound). |
| **`Ctrl+Shift+A`** | `workbench.action.toggleActivityBarVisibility` | Toggle the Activity Bar for distraction-free writing. |

---

## 2. Isolated "LaTeX Mode" Shortcuts (Active ONLY Inside `.tex` Files)

All entries below are placed at the **bottom** of `keybindings.json` and gated by `"when": "editorTextFocus && editorLangId == latex"`, so they never interfere with Python, Java, Markdown, or global UI shortcuts.

| Shortcut | Action Inside `.tex` | Command / Snippet | Outside `.tex` |
| :--- | :--- | :--- | :--- |
| **`Ctrl+S`** | Save & auto-compile (300 ms debounce + auto SyncTeX) | Built-in Save + `autoBuild.run: "onSave"` | Normal save |
| **`Ctrl+Enter`** | Manual build (active recipe) | `latex-workshop.build` | Untouched |
| **`Ctrl+Alt+V`** | Open / focus split PDF preview | `latex-workshop.view` | Untouched |
| **`Alt+Enter`** | Forward SyncTeX (`.tex` cursor → PDF line) | `latex-workshop.synctex` | Untouched |
| **`Ctrl+Click`** *(in PDF)* | Inverse SyncTeX (PDF equation → `.tex` line) | LaTeX Workshop built-in | — |
| **`Ctrl+Alt+C`** | Clean aux clutter (`.aux`, `.log`, `.fls`, `.fdb_latexmk`, …) | `latex-workshop.clean` | Toggles Copilot (VS Code) |
| **`Ctrl+E`** | Wrap selection in `\begin{...}...\end{...}` | `latex-workshop.wrap-env` | Untouched |
| **`Ctrl+Shift+M`** | Insert or wrap selection in inline math `$ ... $` | `\$ ${1:${TM_SELECTED_TEXT}} \$$0` | Untouched |
| **`Ctrl+Alt+A`** | Insert or wrap selection in `\left\| ... \right\|` | `\left\|${TM_SELECTED_TEXT}$0\right\|` | Toggles Sidebar |
| **`Ctrl+Alt+H`** | Insert `Homework(English)-Boxes` template into current `.tex` | `insertSnippet` (`Homework(English)-Boxes`) | Untouched |
| **`Ctrl+I`** *(Antigravity IDE)* | Send selected `.tex` snippet (or whole file if no selection) to AI chat | `antigravity.insertSnippet` / `antigravity.addFileToChat` | Editor default |
| **`Ctrl+I`** *(VS Code)* | Inline Copilot Chat (use for syntax formatting only!) | VS Code Copilot built-in | Editor default |

---

## 3. Inline Math & Structure Snippets (`prefix` + `Tab` inside `.tex`)

Defined in [`scripts/sync-snippets.py`](../scripts/sync-snippets.py) and synced automatically into `snippets/latex.json`:

| Prefix | Expands To | Tabstops |
| :--- | :--- | :--- |
| `qbox` | `\begin{question} ... \end{question}` + `\begin{solution} ... \end{solution}` | `$1` question → `$0` solution |
| `aln` | Unnumbered `\begin{align*} $1 &= $2 \\ &= $0 \end{align*}` | `$1` LHS → `$2` step 1 → `$0` step 2 |
| `frac` | `\frac{$1}{$2}$0` | `$1` numerator → `$2` denominator → `$0` exit |
| `pmat` | 2×2 `\begin{pmatrix} $1 & $2 \\ $3 & $4 \end{pmatrix}$0` | 4 matrix entries → `$0` exit |
| `vmat` | 2×2 `\begin{vmatrix} $1 & $2 \\ $3 & $4 \end{vmatrix}$0` | 4 determinant entries → `$0` exit |
| `env` | Generic `\begin{${1:environment}} $0 \end{${1:environment}}` | Mirrors `$1` in both `\begin` and `\end` |
| `thm` | `\begin{theorem} $0 \end{theorem}` | Cursor inside theorem |
| `prf` | `\begin{proof} $0 \end{proof}` | Cursor inside proof |

---

## 4. Shared LaTeX Macros Pre-Loaded in Templates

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
| `\gold{...}` *(Middle-Earth)* | Rune-gold highlight (`#8C6D3F`) | `\gold{\textit{One Ring}}` |

---

## 5. High-Leverage Standard Editor Shortcuts for LaTeX

Pair your custom bindings with these built-in VS Code / Antigravity IDE shortcuts:

| Shortcut | Action | LaTeX Superpower |
| :--- | :--- | :--- |
| **`Alt+Up / Down`** | Move current line up/down | Reorder steps inside `align*` or matrix rows |
| **`Shift+Alt+Up / Down`** | Duplicate line up/down | Copy an algebra step and tweak only the simplified term |
| **`Ctrl+D`** | Select next matching token | Rename `\phi` → `\varphi` across a whole proof in 2 seconds |
| **`Ctrl+/`** | Toggle `%` comment | Quickly isolate a broken equation when debugging |
| **`Ctrl+Shift+K`** | Delete line | Wipe a stray line without selecting |
| **`Shift+Alt+F`** | Format document | Auto-indent (once `latexindent` is enabled) |
