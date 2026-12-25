# End-to-End Workflow Walkthrough Tutorial

A hands-on, **beginning-to-end practice walkthrough** covering the entire mathematical writing and stylus annotation pipeline — from spinning up a LaTeX homework set in **VS Code (`LaTeX-IDE-Workflow`)**, reviewing it in the enhanced **LaTeX Workshop PDF Reader**, and annotating/studying deeply in **Zournal++** (recommended) with the shared **`.xopp` + `_annotated.pdf`** loop.

> **Time required:** ~20 minutes  
> **Recommended starter file:** [`practice/jacobian_exercise/jacobian_exercise.tex`](../practice/jacobian_exercise/jacobian_exercise.tex) (safe practice file with zero personal data)  
> **For long-term LaTeX drills & books:** See [5-Level Mastery Plan](../LATEX_MASTERY_PLAN.md) and [Keybindings & Snippets Reference](KEYBINDINGS_AND_SNIPPETS.md).

---

## Table of Contents

1. [Part 1 — Install & Personalize the LaTeX IDE Environment](#part-1--install--personalize-the-latex-ide-environment)
2. [Part 2 — Create, Type & Compile Math at Full Speed in VS Code](#part-2--create-type--compile-math-at-full-speed-in-vs-code)
3. [Part 3 — Read, Navigate & Markup in the LaTeX Workshop PDF Reader](#part-3--read-navigate--markup-in-the-latex-workshop-pdf-reader)
4. [Part 4 — Deep Stylus Study & Multi-Tab PDFs in Zournal++ (Recommended)](#part-4--deep-stylus-study--multi-tab-pdfs-in-zournal-recommended)
5. [Part 5 — Practice the Shared `.xopp` + `_annotated.pdf` Loop](#part-5--practice-the-shared-xopp--_annotatedpdf-loop)
6. [Part 6 — Self-Check Graduation Checklist & Quick Fixes](#part-6--self-check-graduation-checklist--quick-fixes)

---

## Part 1 — Install & Personalize the LaTeX IDE Environment

1. **Install prerequisites (Windows):**
   ```powershell
   winget install MiKTeX.MiKTeX
   winget install StrawberryPerl.StrawberryPerl
   winget install Python.Python.3.12
   code --install-extension james-yu.latex-workshop
   ```
   Restart your terminal/IDE and run MiKTeX Console → *Updates* once.
2. **Run the automated installer** from the cloned `LaTeX-IDE-Workflow` directory:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-all.ps1
   ```
   - When prompted, enter your English name, Hebrew name (optional), and email — saved locally to gitignored `config/user.local.json` so your templates personalize cleanly without touching the repo.
   - To include the paired Light/Dark IDE themes (*Better Selenized Light* ↔ *Catppuccin Macchiato*), pass `-IncludeIdePreferences`.
3. **Reload VS Code:** Press `Ctrl+Shift+P` → **`Developer: Reload Window`**.

---

## Part 2 — Create, Type & Compile Math at Full Speed in VS Code

Practice these drills inside [`practice/jacobian_exercise/jacobian_exercise.tex`](../practice/jacobian_exercise/jacobian_exercise.tex) (or press **`Ctrl+Alt+N`** from any tab to spawn a fresh document from the **22-template picker**):

### Drill 2A — Template Launch, Save & Live Preview
1. Press **`Ctrl+Alt+N`** → pick **`Homework(English)-Boxes`** (or **`Homework(Hebrew)-Boxes`** for RTL `XeLaTeX`).
2. Save it (`Ctrl+S`) as `practice_demo.tex` in a scratch folder — LaTeX Workshop automatically compiles it on save (300 ms debounce).
3. Press **`Ctrl+Alt+V`** to open the live split **LaTeX Workshop PDF Reader** beside your code.
4. Press **`Alt+Enter`** inside your `.tex` file to jump to that exact equation in the PDF (**Forward SyncTeX**), then **`Ctrl+Click`** any line in the PDF to jump back to your `.tex` code (**Inverse SyncTeX**).

### Drill 2B — Smart `$`/`$$`, Context-Aware Greek & Math Wrappers
Type the following line by line to build muscle memory with **LaTeX Smart Math Helper**:

1. **Dollar auto-close & display upgrade:**
   - Type `$` → becomes `$|$`. Type a second `$` immediately → upgrades to `$$|$$`.
   - Press `Backspace` once → cleanly downgrades back to `$|$`.
   - Type `x^2` then `$` → smoothly overtypes the closing `$` without doubling.
2. **Context-aware Greek (36 triggers + `Tab`):**
   - In plain prose, type `Let lam and phi satisfy` using `lam` + `Tab` → inserts `$\lambda$`, and `phi` + `Tab` → inserts `$\varphi$`.
   - Inside `$...$` or `align*`, type `Gamm` + `Tab` → inserts bare `\Gamma` (no duplicate `$` signs!).
3. **Math & differential-geometry wrappers (19 triggers + `Tab`):**
   - Try `pard` + `Tab` (partial derivative), `nab` + `Tab` (`\nabla`), `norm` + `Tab` (`\norm{}`), `RR` + `Tab` (`\mathbb{R}`).
4. **Wrapping shortcuts:**
   - Highlight `det D_\Phi`, press **`Ctrl+Alt+A`** → wraps in `\left| ... \right|`.
   - Press **`Ctrl+Shift+M`** → wraps in inline `$ ... $`.
   - Highlight 3 lines and press **`Ctrl+E`** → wraps in `\begin{...}...\end{...}`.
5. **Quick cleanup:** Press **`Ctrl+Alt+C`** to remove `.aux`, `.log`, and `.fls` build clutter.

---

## Part 3 — Read, Navigate & Markup in the LaTeX Workshop PDF Reader

With your compiled PDF open in the VS Code split pane, practice the enhanced **LaTeX Workshop PDF Reader** controls:

1. **IDE-synced GPU Themes (6 themes, 0 ms per-frame overhead):**
   - Hover over the **Theme icon** in the top-right PDF toolbar (or press **`T`**) to switch between **Original White**, **Nord Light**, **Firefox Sepia**, **Nord Dark**, **Darker (Obsidian)**, and **Pure B&W Inverted**.
   - Press **`Ctrl+Alt+T`** anywhere in VS Code to toggle Light/Dark mode — watch the PDF viewer automatically follow (**Nord Light ↔ Nord Dark**)!
2. **Okular-style smooth navigation:**
   - **Hand drag:** Click and drag smoothly across pages (105% Okular-tuned drag response + 64-page RAM cache).
   - **Zero-delay `Space` hold-to-pan:** While in Pen/Highlighter/Eraser mode, hold **`Spacebar`** to pan instantly with zero accidental marks; release to snap straight back to your tool.
   - **Precision zoom:** Use **`Ctrl+Wheel`**, **Middle-Drag**, or **Stylus Button 2** hold + drag for 1%-precision zoom with a transient zoom HUD pill. Notice the PDF toolbar keeps the **page counter** clearly visible as you scroll.
   - **Pop-out distraction-free reading:** Drag the PDF tab to a second monitor/window and press **`F11`** to toggle Full Screen + Compact Mode together.
3. **Quick stylus & mouse ink markup:**
   - Press **`P`** (Pen — defaults to **adaptive black**, which stays dark on light themes and flips to crisp light ink on dark themes!), **`L`** (3-size Highlighter), or **`E`** (whole-stroke Eraser). Notice the **GPU reticle cursor stays visible** for Pen, Highlighter, and Eraser!
   - Use **`Up`/`Down`/`Left`/`Right`** arrows while the vertical brush menu is open to pick brush size or color.
   - With a pen tablet: **Hold Stylus Button 1** to temporarily erase and release to resume writing; **Hold Stylus Button 2 + drag** to zoom.
   - Stop writing for 800 ms — your markup automatically exports to `<doc>_annotated.pdf` (clean white paper + crisp black/color ink) without altering `<doc>.pdf`.

---

## Part 4 — Deep Stylus Study & Multi-Tab PDFs in Zournal++ (Recommended)

When you move from quick compile-checks to **long study sessions, heavy handwritten derivations, multi-PDF comparison, or scratchpad math**, switch to **Zournal++** (the primary, recommended annotation app in this ecosystem):

1. **Launch Zournal++ portably** (from your cloned `Zournal` repository):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\launch-zournal.ps1
   ```
   *(Optional one-time Start Menu & "Open With" registration without admin rights: `.\windows-setup\register-zournalpp.ps1`.)*
2. **Explore the default cockpit:**
   - Pure-black Windows title bars on the main window and every dialog (*Preferences*, *Select Background Color*, *Insert LaTeX*).
   - **Floating Toolbox** layout with `Fine / Medium / Thick` above 11 dynamic colors on the left sidebar, `#fee7c4` warm graph canvas, **Hand** active on launch, **adaptive black** default pen, and shortcut tooltips on every button.
3. **Practice keyboard + stylus speed:**
   - **`P`** / **`L`** → selects Pen / Highlighter and shifts focus to the left sidebar (`↑`/`↓` + `Enter` picks thickness/color and jumps back to canvas; `Esc` cancels). Press **`1`–`9`/`0`** for instant palette colors.
   - **`E`** → quick tap toggles Eraser ↔ last tool; holding **`E`** / **Stylus Button 1** acts as a temporary hold-to-erase trigger.
   - **`H`** or **Hold `Spacebar`** → smooth VSync kinetic Hand drag.
   - **Middle-Drag**, **`Z`** (Eyeglass Zoom), or **Stylus Button 2 / `Space` + Button 1/2** → smooth continuous drag-to-zoom; **`W`** toggles Fit Width ↔ Fit Page.
   - **`Ctrl+Shift+X`** → opens the `675 × 415` dark-chrome **Insert LaTeX** dialog to drop rendered math directly onto your notes.
   - **`Ctrl+Shift+F`** → enters complete OS fullscreen **Full View** (hiding all bars and tabs; press again to restore).
4. **Master the 19-theme switcher & PDF Grid Overlay:**
   - Press **`T`** to cycle your 6 quick-slot themes (Slot 0 fixed to **Original White**; Slots 1–5 default to **Catppuccin Latte**, **Sepia**, **Dracula**, **Catppuccin Mocha**, **Pure B&W Inverted**).
   - **Drag and drop** quick-slot swatches on the toolbar to reorder them, or click **`▾ More Themes`** to apply any of the **19 themes** and drag favorites onto Slots 1–5. Notice the left-sidebar colors update dynamically with each theme!
   - Press **`G`** on any PDF to toggle the **5 mm graph grid overlay** and click its chevron to adjust grid opacity (`5%–100%`).
5. **Practice Multi-File Tabs:**
   - Drag two PDFs onto Zournal++ to open them side-by-side in tabs; press **`Ctrl+T`** for a blank scratchpad tab, **`Ctrl+Tab`** / **`Ctrl+Shift+Tab`** to switch, **`Ctrl+W`** (or middle-click) to close, and **`Ctrl+Shift+T`** to reopen a closed tab.
   - Try dragging an **already-open** PDF onto Zournal++ again — it automatically **focuses the open tab** instead of creating a duplicate!

---

## Part 5 — Practice the Shared `.xopp` + `_annotated.pdf` Loop

Complete this 3-minute round-trip to see how VS Code and Zournal++ interoperate cleanly without conflicts:

1. Take the `practice_demo.pdf` you compiled in Part 2 and drag it into **Zournal++**.
   - Before drawing, verify the folder contains only `practice_demo.tex` and `practice_demo.pdf`.
2. Switch Zournal++ to **Dracula** (dark mode), press **`P`**, and write a quick proof step using the default **Adaptive Black** pen (Color `1`) plus a colored accent (Color `2`).
3. Inspect the folder right away:
   - `practice_demo.pdf` — **pristine & unlocked** (loaded into RAM on Windows).
   - `practice_demo.xopp` — **created on your 1st stroke**; stores lossless editable vector ink.
   - `practice_demo_annotated.pdf` — **atomically updated on every stroke** in the background.
4. Open `practice_demo_annotated.pdf` in VS Code or any PDF viewer:
   - Confirm that despite annotating in **Dracula** dark mode, `practice_demo_annotated.pdf` has **clean white paper and crisp black + colored ink** ready for printing or submission!
5. Close the tab in Zournal++, then drag **`practice_demo.pdf`**, **`practice_demo.xopp`**, or **`practice_demo_annotated.pdf`** back into Zournal++:
   - Confirm your earlier strokes are still **100% editable and erasable**, and no `practice_demo_annotated_annotated.pdf` is ever created.
   - *(Note: Edit a given file sequentially — finish/close in one app before editing in the other — to avoid overwriting concurrent changes.)*

---

## Part 6 — Self-Check Graduation Checklist & Quick Fixes

### Graduation Checklist
- [ ] Spawned a template with `Ctrl+Alt+N`, compiled with `Ctrl+S`, and jumped back and forth with `Alt+Enter` / `Ctrl+Click`.
- [ ] Used `$`/`$$` auto-close, context-aware Greek (`lam`, `phi`, `Gamm`), and `Ctrl+Shift+M` / `Ctrl+Alt+A` / `Ctrl+E`.
- [ ] Toggled IDE + PDF themes together with `Ctrl+Alt+T` and drew adaptive black ink with visible Eraser/Highlighter cursors in LaTeX Workshop PDF Reader.
- [ ] Opened multiple PDFs in **Zournal++** tabs, tested duplicate-tab focus, dragged a custom theme into Quick Slots 1–5, and toggled the PDF grid overlay (`G`) and Full View (`Ctrl+Shift+F`).
- [ ] Verified the 1st-stroke `.xopp` + clean white `_annotated.pdf` round-trip while viewing in a dark theme.

### Quick Fixes
| Symptom | Fix |
| :--- | :--- |
| LaTeX Workshop updated and reset PDF themes / `$$` preview | Re-run `scripts\pdf-themes\install-pdf-themes.bat` and `python scripts\patch-math-preview.py`, then reload VS Code. |
| Template shows `Your Name` instead of your name | Edit `config\user.local.json` and run `python scripts\sync-snippets.py`. |
| Middle-Earth template reports missing `Aniron` font | Run `powershell -ExecutionPolicy Bypass -File scripts\install-fonts.ps1`. |
| Want to try or remove experimental Zournal PDF Studio | Switch to the separate experimental `feat/track3-pdf-studio-editor` branch and run `scripts\paz-pdf-studio\install-pdf-studio.ps1` (or `-Uninstall`); it never alters LaTeX Workshop's PDF viewer. |
