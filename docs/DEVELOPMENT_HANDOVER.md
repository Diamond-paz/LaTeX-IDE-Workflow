# Development Handover — LaTeX Workshop PDF Reader

State of 29 December 2026, branch `exp/claude-review`. This document is for the next developer or AI assistant who continues the work. It describes what was changed and why, how the changed parts work, how to test and install, how to undo a change, and what is still open.

The companion project **Zournal++** has its own `docs/DEVELOPMENT_HANDOVER.md`. Both programs share the same files, so read both before you change anything about saving.

**Contents:** [Rules](#1-rules-for-further-work) · [Overview](#2-overview-of-the-code) · [Changes](#3-what-was-changed) · [Test and install](#4-test-and-install) · [Undo](#5-undoing-a-change) · [Open points](#6-open-points) · [Merging](#7-merging)

---

## 1. Rules for further work

The owner of the project has set these rules. They still apply.

- Work only on `exp/claude-review`. It starts at `8359bf9`, the tip of `feat/track2-pdf-reader-fixes`. Leave all `feat/` branches alone, above all `feat/track3-pdf-studio-editor` at `7dbaa32`.
- Do not change, stage or merge `scripts/paz-pdf-studio/`. This folder is untracked on purpose.
- One fix is one commit, so that each can be undone by itself. Use plain words in commit messages.
- Do not push, merge, force-push, rewrite history or change `git config` without being asked to.
- Do not edit `docs/screenshots/`.
- The code for the Hand tool, the stylus and the cursors was once taken back to commit `4729065` on purpose, because later versions were unstable. Do not bring back `#doqStylusNavReticle`, `data-doq-reticle-exclusive` (`cursor: none !important`), or `pointerdown`/`pointermove` listeners in `doq-stylus.js` that are always active.
- No personal paths, e-mail addresses or internal abbreviations in tracked files or commit messages. The tools are called **Zournal++**, **LaTeX Workshop PDF Reader** and **Zournal PDF Studio**.

## 2. Overview of the code

The reader is the PDF.js viewer of the LaTeX Workshop extension. The installer adds our scripts to it. A small extension runs next to it in VS Code or Antigravity and does what a web page cannot do, such as reading and writing files.

| Part | File | Task |
| :--- | :--- | :--- |
| Viewer | `scripts/pdf-themes/doq-themes.js`, `.css` | Themes, zoom, Hand tool, Space bar, eyeglass, page cache, Esc in full screen |
| Viewer | `scripts/pdf-themes/doq-ink.js`, `.css` | Pen, highlighter, eraser, undo, saving, cursors |
| Viewer | `scripts/pdf-themes/doq-stylus.js` | Stylus buttons and their settings |
| Extension | `scripts/latex-dollar-autoclose/extension.js` | Commands, starting Zournal++, SyncTeX jumps, saving on close |
| Extension | `scripts/latex-dollar-autoclose/ink-server.js` | WebSocket server on `127.0.0.1:41937`, drafts, live updates, export of `_annotated.pdf` |
| Extension | `scripts/latex-dollar-autoclose/xopp-codec.js` | Reading and writing `.xopp` |

### Messages between viewer and extension

| Viewer sends | Extension answers | Purpose |
| :--- | :--- | :--- |
| `load_ink` | `loaded_ink` | All ink of a document, with the revision of the file |
| `sync_draft` | — | Safety copy of unsaved ink, 250 ms after the last edit |
| `save_ink` | `saved_ink` | Save, 800 ms after the last edit or with Ctrl+S |
| — | `external_ink_updated` | The file was changed by Zournal++ or another viewer |
| `open_in_zournal` | `opened_in_zournal` | Open the document in Zournal++, with the information whether the editor is dark |
| `synctex_goto` (sent by Zournal++) | `synctex_ok` | Jump to a line in the `.tex` file |

### How saving works

For `<name>.pdf`, the ink is in `<name>.xopp`, a zipped XML file that Zournal++ also uses. These statements must stay true:

1. **The reader owns only plain pen and highlighter strokes in the layer named `PDF Reader`.** Everything else in the file is copied byte for byte: other layers, text, images, dashed or filled strokes, strokes with pressure.
2. **A stroke that was not edited keeps its original XML.** Strokes are recognised by their content.
3. **A save names the revision it is based on.** Ink that another program has added since then is kept.
4. **A file that cannot be read is not an empty file.** The viewer shows an error and does not replace anything.
5. **A draft is removed only when its ink is in the file.**
6. **A page of the PDF belongs to the first page in the `.xopp` file with that number.** Duplicated and inserted pages are left alone. Ink on pages past the end of the PDF is kept until the page returns.
7. **`<name>_annotated.pdf` is left to Zournal++** when the document contains something the reader cannot draw.

## 3. What was changed

All commits are on `exp/claude-review`, oldest first. The commit messages contain more detail.

### First batch: no lost ink

| Commit | Problem | Solution |
| :--- | :--- | :--- |
| `ddcdaa5` | There were no automatic tests. | `npm test` in `scripts/latex-dollar-autoclose`. |
| `e258754` | Documents with much ink were not saved, without a message. Browsers split WebSocket messages above about 100 KB, and the server dropped the pieces. | Frames are read according to RFC 6455. The limit is 64 MB, and the viewer reports when it is reached. |
| `0e87ddd` | An empty layer (`<layer/>`) was merged with the next one. Each save then added another copy of the ink. | The slash is no longer taken for an attribute. |
| `aa0e7b4` | A save removed text, images and pressure strokes that Zournal++ had put into the reader's layer. | See statements 1 and 2 above. |
| `2fef2be` | Duplicated pages doubled their ink with each save. After a recompile with fewer pages, ink was deleted. | See statement 6 above. Identical copies from earlier versions become one stroke. |
| `cea51e6` | Ink was lost when loading, saving and drafts overlapped, when two viewers were open, or after a crash. | See statements 3 to 5 above. F5 no longer drops unsaved ink. |
| `2e89786` | A save removed the text and images of Zournal++ from `_annotated.pdf`. | See statement 7 above. |

### Second batch: stylus

**Button 1 stayed on the Eraser (`bc962a4`).** The Huion driver sends an `E` key for this button. A tap while the Eraser was active only opened or closed the brush menu, so the first tap selected the Eraser and no later one left it. Now:

- A tap returns to the last drawing tool (`toggleEraserTool()`).
- A press of up to 400 ms (`ERASER_TAP_MS`) that erased nothing is a tap, because pen buttons are slower than keys.
- The release is recognised with any modifier key or keyboard layout (`isEraserKey()`). A missed release or a pen lifted out of range no longer leaves the temporary Eraser active.

**Holding Space was unpredictable (`f6d2aea`).**

- Releasing Space ends the pan at once, even if the pen is still down. The page does not glide on.
- Only a real tap scrolls: shorter than 220 ms, less than 8 pixels of movement, and no stroke or zoom at the same time.
- If the window loses focus while Space is down, the next key repeat resumes the Hand tool.
- A second pointer cannot take over a running pan. The browser no longer scrolls with the pen itself, which used to cancel the pan.

**Ghost images behind the cursor (`b9e3b1a`).** Each tool drew its cursor twice: once as the native cursor and once as a floating element that followed one or more frames later. The floating element is gone. Each tool now has one native cursor at its true size (`buildToolCursor()`). Nothing in the page moves any more while the pen hovers. The sampling of strokes was not changed.

**More reliable tests (`a8c9622`).** On a busy computer the tests looked at the page before its theme was applied. They now wait until the viewer has settled.

### Third batch: keys, contact and SyncTeX

| Commit | What it does |
| :--- | :--- |
| `f7b3c6d` | **Open in Zournal++** tells whether the editor is dark, and Zournal++ then uses its dark theme. A reload never changes a theme. |
| `81c9b0e` | `X` shows the pages sidebar (it was `C`), `C` goes to the next of the four colours, `B` to the next brush size. Pen, highlighter and eraser each keep their own size. |
| `546a66a` | Tools of the stylus buttons start with the contact of the tip, at any pressure, and never while the pen hovers. Space with Button 1 is the Magnifying Glass, Space with Button 2 zooms, also if the driver sends Button 2 as the right button of a mouse. |
| `a934207` | Alt+Click jumps to the source. It was Ctrl+Click. |
| `d05ac74` | The eraser cursor has the colours of the theme and is crisp at every display scale. |
| `34c97b1` | Alt+Enter also shows the line in Zournal++. |

**Alt+Click.** LaTeX Workshop itself listens for Ctrl+Click. The viewer takes a real Ctrl+Click away from it and passes Alt+Click on in the form LaTeX Workshop expects. On a link, Alt+Click does not start a download. Releasing Alt after a jump does not open the menu bar of the editor.

**Alt+Enter.** The key runs the command `paz-local.synctexForward`. It calls `latex-workshop.synctex` if the reader is open (see the fourth batch) and writes one line to the named pipe `\\.\pipe\zournalpp-editor-<Windows user>`: `synctex-forward`, line, column and file, separated by tabs. If Zournal++ is not running, there is no pipe and nothing else happens. The key must be bound to this command in `keybindings.json`; `config/keybindings.latex.json` has the entry.

### Fourth batch: open viewers, jump outline, Esc

| Commit | Problem | Solution |
| :--- | :--- | :--- |
| `8e95bd6` | Alt+Enter opened the reader even if only Zournal++ showed the PDF. | The jump goes only to viewers that are already open. |
| `e8fe657` | After Alt+Click in Zournal++ only the cursor moved. The target was hard to find. | The whole source line is outlined, as after a jump from the reader. |
| `aa0e559` | Esc did not leave the full screen of F11. | The reader checks whether it needs the key itself, and otherwise ends the full screen. |

**Alt+Enter, only open viewers.** `latex-workshop.synctex` calls `locate()` of LaTeX Workshop, which opens the reader if there is none. `isPdfReaderOpen()` in `ink-server.js` therefore asks first. It looks at the same list of open readers as LaTeX Workshop (`getClients()` in its `pdfviewermanager.js`, found through `require.cache` because all extensions share one process), and at the tabs of the editor. If a version of LaTeX Workshop is built differently, only the tabs decide. With another program as viewer (`latex-workshop.view.pdf.viewer` is `external`) the jump is always passed on.

| Open viewers | Alt+Enter |
| :--- | :--- |
| Only Zournal++ | Jumps in Zournal++. The reader is not opened |
| Only the reader, in a tab, a floating window or a browser | Jumps in the reader. A reader behind another tab comes to the front |
| Both | Jumps in both |
| None, or only with another PDF | Nothing opens. The status bar says that no open viewer shows the document |

Zournal++ answers on the pipe with `shown` or `not-open`. A version without this answer closes the connection, and the extension then assumes that it jumped. `Ctrl+Alt+J` is still the command of LaTeX Workshop, which opens the reader.

**Outline.** `outlineJumpTarget()` in `extension.js` uses the same border as LaTeX Workshop, which removes its own after half a second. After a jump from another program the user first has to look over, so the outline stays until the editor window has had the focus for 0.8 seconds, at most 2.5 seconds. The file opens in the tab it already has, else next to the text, so that it does not cover the PDF.

**Esc in full screen.** Nothing swallowed the key: the reader passes Esc on, but VS Code has no keybinding that leaves full screen with it. Binding Esc itself would be wrong, because it would also end the full screen while Esc closes a menu in the reader. So the reader decides (`hasOtherUseForEsc()` in `doq-themes.js`):

1. If a menu, a dialog, the search or an edit is open, or something is being drawn or dragged, Esc is for that.
2. In a text field, such as the page number, the first Esc leaves the field.
3. Otherwise, if the window covers the whole screen, the reader reports a key that no keyboard has: `Ctrl+Alt+Shift+F19`. If the screen has no taskbar, a maximized window has the same size, and it reports `F20` instead.
4. The extension has keybindings for both in its `package.json`. They run `workbench.action.toggleFullScreen` in the main window and `paz-local.exitFullScreenCompact` in a floating window. For `F20`, a floating window must also be in compact mode. No entry in `keybindings.json` is needed.

### Changed behaviour the user may notice

- The key for the pages sidebar is `X`, no longer `C`.
- `Ctrl+Click` on the PDF no longer jumps; `Alt+Click` does.
- `Alt+Enter` no longer opens the reader. `Ctrl+Alt+V` opens it.
- `Esc` leaves the full screen of `F11` while the reader has the focus. In the text editor `Esc` does what it always did.
- Pressing `E` while the Eraser is active returns to the last drawing tool.
- If a document contains text or images from Zournal++, saving in the reader does not update `_annotated.pdf`. Ctrl+S says so. Zournal++ updates it.

## 4. Test and install

```powershell
# Tests. They need Node.js. The viewer tests also need Chrome or Edge, others are skipped without Zournal++ or TeX.
cd scripts\latex-dollar-autoclose
npm install
npm test

# Install into VS Code and Antigravity
powershell -NoProfile -ExecutionPolicy Bypass -File ..\pdf-themes\install-pdf-themes.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-dollar-autoclose.ps1
```

- Reload each editor window afterwards (**Developer: Reload Window**).
- Run the installer again after each update of LaTeX Workshop, because the update replaces the viewer.
- Last result: **112 of 112 tests passed**. The three older test scripts of the owner, which are not in the repository, pass as well.
- The viewer tests run the real scripts in a browser without a window. The input goes through the browser, including key repeat, hovering and buttons. The PDF.js objects are replaced by small stand-ins. Set `CHROME_PATH` to choose a browser. Set `READER_SRC` to a folder with other versions of the scripts to compare.
- The fourth batch was also tested in the real VS Code 1.151 (LaTeX Workshop 10.21.1) and Antigravity (10.13.1), each with a temporary profile on a hidden desktop: 13 checks for Alt+Enter and 26 for the outline and Esc, in the main window and in a floating one. **All passed in both.** These scripts are not in the repository. The owner has them in `claude-native-tests/vscode`: `node e2e.js code` or `node e2e.js antigravity`.

## 5. Undoing a change

Each line was tested in a separate clone: the commands run without conflicts. Install the scripts again and reload the editor windows afterwards. `git revert` adds a new commit and keeps the history.

| To undo | Command |
| :--- | :--- |
| Esc in full screen | `git revert aa0e559` |
| Outline after a jump | `git revert e8fe657` |
| Alt+Enter only in open viewers | `git revert 8e95bd6` |
| Alt+Enter in Zournal++ | `git revert 8e95bd6 34c97b1` |
| Colours of the eraser cursor | `git revert d05ac74` |
| Alt+Click | `git revert aa0e559 a934207` |
| Buttons with contact | `git revert 546a66a` |
| Keys `X`, `C`, `B` | `git revert aa0e559 81c9b0e` |
| Dark editor | `git revert f7b3c6d` |
| Waiting in the tests | `git revert a8c9622` |
| Single cursor image | `git revert <docs> aa0e559 e414d48 d05ac74 546a66a 81c9b0e b9e3b1a` |
| Space bar | `git revert aa0e559 546a66a f6d2aea` |
| Button 1 | `git revert <docs> aa0e559 e414d48 d05ac74 546a66a 81c9b0e a8c9622 b9e3b1a bc962a4` |
| Annotated PDF left to Zournal++ | `git revert 2e89786` |
| Overlapping loads and saves | `git revert 2e89786 cea51e6` |
| Page changes | `git revert 2e89786 cea51e6 2fef2be` |
| Foreign content in the reader's layer | `git revert 2e89786 cea51e6 2fef2be aa0e7b4` |
| Empty layers | `git revert 2e89786 cea51e6 2fef2be aa0e7b4 0e87ddd` |
| Large saves | `git revert 2e89786 cea51e6 e258754` |
| Everything | `git revert 8359bf9..exp/claude-review` |

`<docs>` is the commit that describes the fourth batch: `git log -1 --format=%h --grep="describe the fourth batch"`.

After undoing Alt+Enter, bind the key to `latex-workshop.synctex` again in the `keybindings.json` of each editor.

## 6. Open points

### Needs a check with the real device

The tests send input to a browser, but they cannot replace the pen and the editor window.

- Button 1: repeated taps alternate between Pen and Eraser, holding erases temporarily.
- Space: hold to pan, release returns to the tool.
- Space with a held button: zoom with a light touch, nothing while the pen hovers.
- `F11` and `Esc` with the pen in the hand, above all in a floating window on the second screen.
- Whether the outline after `Alt+Click` in Zournal++ stays long enough.
- No ghost image behind the cursor inside VS Code and Antigravity. This was checked in Chrome only.
- Whether the cursor changes at once when `E` is pressed while the pen does not move. Browsers may wait for the next movement.
- Saving a document with a lot of ink (above 100 KB) in the real viewer.

### Known limits

- **The reader cannot tell two tablets apart.** A web page does not learn which tablet a pen belongs to, so the pressure curve for older pens exists only in Zournal++. The reader depends less on pressure anyway: it changes the width between 0.68 and 1.32 times, and the thinnest line is still clearly visible.
- If the reader saves while Zournal++ has changes that are not in the file yet, Zournal++ does not overwrite the file. It marks the tab as unsaved and offers to keep both versions.

### Ideas

- See [TODO.md](../TODO.md) for the features that are planned.

## 7. Merging

State on the evening of 29 December 2026:

- `exp/claude-review` starts at `8359bf9` and merges into `main` without conflicts. Everything in it is tested and complete.
- **The owner's own edits are not part of `exp/claude-review`.** They were left uncommitted here on purpose: the Antigravity chat key, `abs`/`abss`, LaTeX inline chat and dictation rules, extension version 1.4.6. Since then they have been saved as commit `ba8f0a7` on `iter/templates-macros-ux`. That branch is based on `aa0e559`, the last commit with code of this review, and is still being worked on.
- Merge `exp/claude-review` first, then `iter/templates-macros-ux` when it is finished. The installed extension needs both: installing from `exp/claude-review` alone would remove the owner's edits from the editors.
- **Do not add to a commit:** `scripts/paz-pdf-studio/`, and the task lists `next-iteration.md` and `Workflow Iteration — Templates, Macros.md` unless the owner asks for it. Avoid `git add -A`.
- After merging, run both installers (section 4) and reload the editor windows.
