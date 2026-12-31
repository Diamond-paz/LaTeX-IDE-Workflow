# Development Handover — LaTeX Workshop PDF Reader

State of 30 December 2026, branch `exp/claude-review`. This document is for the next developer or AI assistant who continues the work. It describes what was changed and why, how the changed parts work, how to test and install, what is still open, and how the branches belong together.

The companion project **Zournal++** has its own `docs/DEVELOPMENT_HANDOVER.md`. Both programs share the same files, so read both before you change anything about saving.

**Contents:** [Rules](#1-rules-for-further-work) · [Overview](#2-overview-of-the-code) · [Changes](#3-what-was-changed) · [Test and install](#4-test-and-install) · [Open points](#5-open-points) · [Branches and merging](#6-branches-and-merging)

---

## 1. Rules for further work

The owner of the project has set these rules. They still apply.

- Work only on `exp/claude-review`, until the owner has it merged. [Section 6](#6-branches-and-merging) shows how the branches belong together. Leave `feat/track3-pdf-studio-editor` at `7dbaa32` alone.
- Do not change, stage or merge `scripts/paz-pdf-studio/`. This folder is untracked on purpose.
- One fix is one commit. Use plain words in commit messages.
- Optimizations need a measurement before and after.
- Do not push, merge, force-push, rewrite history or change `git config` without being asked to.
- Do not edit `docs/screenshots/`.
- The code for the Hand tool, the stylus and the cursors was once taken back to commit `4729065` on purpose, because later versions were unstable. Do not bring back `#doqStylusNavReticle`, `data-doq-reticle-exclusive` (`cursor: none !important`), or `pointerdown`/`pointermove` listeners in `doq-stylus.js` that are always active.
- No personal paths, e-mail addresses or internal abbreviations in tracked files or commit messages. The tools are called **Zournal++**, **LaTeX Workshop PDF Reader** and **Zournal PDF Studio**.

## 2. Overview of the code

The reader is the PDF.js viewer of the LaTeX Workshop extension. The installer adds our scripts to it. A small extension runs next to it in VS Code or Antigravity and does what a web page cannot do, such as reading and writing files.

| Part | File | Task |
| :--- | :--- | :--- |
| Viewer | `scripts/pdf-themes/doq-themes.js`, `.css` | Themes, zoom, Hand tool, Space bar, eyeglass, keyboard focus, Esc in full screen |
| Viewer | `scripts/pdf-themes/doq-ink.js`, `.css` | Pen, highlighter, eraser, undo, saving, cursors |
| Viewer | `scripts/pdf-themes/doq-stylus.js` | Stylus buttons and their settings |
| Viewer | `scripts/patch-fast-viewer.py` | Changes in the viewer itself, such as keeping the pictures of 64 pages |
| Extension | `scripts/latex-dollar-autoclose/extension.js` | Commands, starting Zournal++, SyncTeX jumps, saving on close |
| Extension | `scripts/latex-dollar-autoclose/package.json` | Settings and the keybindings for Esc in full screen |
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

### One service for all editor windows

The port of the service is fixed in the viewer, so all windows of VS Code and Antigravity share one service. The first window that opens runs it. Every other window keeps a connection to it (`waitForPort()` in `ink-server.js`). When the first one closes, another one takes over within about a second. The viewers connect again by themselves, at first after one second, later with pauses of up to 30 seconds. They send ink that is not saved yet and then load the file again.

Only programs and pages of this computer may connect (`isAllowedOrigin()`): programs that name no origin, such as Zournal++, and pages from `127.0.0.1`, `localhost` or `[::1]`. All others get the answer 403. A web page in a browser could otherwise read and change notes.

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

**Esc in full screen.** This was only half of the solution, see the fifth batch for the other one. The reader passes Esc on, but VS Code has no keybinding that leaves full screen with it. Binding Esc for the reader would be wrong, because it would also end the full screen while Esc closes a menu there. So the reader decides (`hasOtherUseForEsc()` in `doq-themes.js`):

1. If a menu, a dialog, the search or an edit is open, or something is being drawn or dragged, Esc is for that.
2. In a text field, such as the page number, the first Esc leaves the field.
3. Otherwise, if the window covers the whole screen, the reader reports a key that no keyboard has: `Ctrl+Alt+Shift+F19`. If the screen has no taskbar, a maximized window has the same size, and it reports `F20` instead.
4. The extension has keybindings for both in its `package.json`. They run `workbench.action.toggleFullScreen` in the main window and `paz-local.exitFullScreenCompact` in a floating window. For `F20`, a floating window must also be in compact mode. No entry in `keybindings.json` is needed.

### Fifth batch: Esc from everywhere, one service, less memory

| Commit | Problem | Solution |
| :--- | :--- | :--- |
| `d711c65` | In the real editors Esc still did not leave the full screen. | The keyboard was in the text editor, not in the reader. See "Esc from the text editor" below. |
| `8382c16` | A stroke disappeared if another part of the window or another program took the keyboard while it was drawn. | Only the pen or the mouse ends a stroke. If its end is not reported, the next movement without contact or the next contact ends it, and the stroke stays. |
| `e313d21` | The ink of all pages was kept as pictures and drawn again with every change. | Only pages in use have ink pictures. See "Ink on pages in use" below. |
| `46fc70d` | When the editor window that was opened first was closed, no ink was saved any more, without a message. | Another window takes over the service. See "One service for all editor windows" above. |
| `d235f07` | Any web page that was open in a browser could connect to the service. | Only this computer may. |
| `1c28731` | **Open in Zournal++** for `a.pdf` also closed the tab of `beta.pdf`. | The name of the tab must be the same, not only its end. |
| `9048890` | A function for a larger page cache had no effect any more, because PDF.js has changed. | It is gone. The cache of 64 pages comes from `patch-fast-viewer.py`, as before. |

**Esc from the text editor.** Keys go to the part of the window that has the keyboard. `F11` is a key of the editor and works everywhere, so it looked as if the reader had the keyboard. It had not. The Hand tool of PDF.js (`latex-workshop.view.pdf.hand`) suppresses everything else that a click does, also that the page gets the keyboard. So after a click on the PDF, Esc still went to the text editor, which has other uses for it. Now:

1. A press on the PDF gives the reader the keyboard (`window.focus()` in `doq-themes.js`). From then on the reader decides, as described in the fourth batch. The reader can therefore also lose the keyboard while something is drawn, for example when a panel opens. So nothing in it may take a `blur` event for the end of a stroke.
2. The extension has a keybinding for Esc in its `package.json` for a text editor that has the keyboard. The sixth batch added the other places.

**Ink on pages in use.** PDF.js keeps the pictures of 64 pages and empties all others, together with the ink on them. The viewer then drew the ink of all pages again. `isPageInUse()` in `doq-ink.js` now draws ink only on pages that PDF.js has drawn or that are visible. The others get their ink together with the page. Measured with 100 pages of 40 strokes, one page visible:

| | Before | After |
| :--- | ---: | ---: |
| Pictures with ink | 200, 1023 MB | 8, 41 MB |
| Memory of the reader after opening | 1.35 GB | 0.35 GB |
| Memory of the reader at 300 % | 7.85 GB | 0.57 GB |
| Showing new ink from Zournal++ | 24 to 67 ms | 3 to 7 ms |
| Changing the theme | 23 to 34 ms | 4 to 17 ms |

While scrolling, zooming, jumping and changing the theme, no frame showed a page without its ink.

### Sixth batch: Esc wherever the keyboard is

| Commit | Problem | Solution |
| :--- | :--- | :--- |
| `b90a922` | Esc still failed in daily use. | It works in all parts of the window except the terminal now, see below. |

**Why the fifth batch was not enough.** There were two reasons:

1. **It was not installed.** The installer of `iter/templates-macros-ux` ran later and replaced the extension by its own version, which did not have the keybinding. Whoever installs from a branch installs only what that branch contains.
2. **It covered only the text editor and the PDF page.** Esc did nothing while the keyboard was in the file list, the search, the problems or output, a Markdown preview or a chat. It also did nothing while no part of the window had the keyboard, for example after a click on the title bar or after a panel was closed.

**Who handles Esc now.** The keybindings are in `package.json` of the extension, **no entry in `keybindings.json` is needed**. Each one requires full screen, so Esc can never turn it on.

| Where the keyboard is | What Esc does |
| :--- | :--- |
| Text editor in the main window | `workbench.action.toggleFullScreen` |
| PDF page | The reader decides, as described in the fourth batch |
| File list, search, problems, output, previews, nowhere | `paz-local.leaveFullScreen` |
| Chat of Copilot, without an answer in progress | `paz-local.leaveFullScreen` |
| Chat of Claude or Antigravity | The first press belongs to the chat, a second one within 0.7 seconds leaves full screen |
| Text editor in a floating window in full screen | `paz-local.leaveFullScreen`, which also ends compact mode |
| Terminal | Nothing. Esc belongs to the program that runs there |

- **Other uses of Esc come first.** Keybindings of an extension are stronger than those of the editor. This is why the conditions exclude suggestions, the search in a file, snippets, selections, several cursors, peek views, menus, dialogs, notifications and so on, about 55 in a text editor. If a new version of an editor gets another one, add it to the lists. Write them as `!a && !b`: conditions with `||` inside are multiplied out by the editor and quickly get too large.
- **Three uses of Esc in lists are given up in full screen:** clearing the selection of a list, going one level up in the settings, and clearing the commit message.
- **One press counts once.** LaTeX Workshop forwards every key of the reader to the editor. The reader therefore reports each Esc on which it decides with a key that no keyboard has (`Ctrl+Alt+Shift+F21`, command `paz-local.escIsForReader`), and `leaveFullScreen` ignores the forwarded copy. If the page does not see that the window is in full screen (on a busy computer it learns this late) and nothing in the reader needs the key, it reports nothing, and the editor decides.
- **Floating windows** have no condition for full screen. The extension keeps that state itself (`paz-local.floatingFullScreen`).

### Changed behaviour the user may notice

- The key for the pages sidebar is `X`, no longer `C`.
- `Ctrl+Click` on the PDF no longer jumps; `Alt+Click` does.
- `Alt+Enter` no longer opens the reader. `Ctrl+Alt+V` opens it.
- `Esc` leaves the full screen of `F11` from everywhere but the terminal. If something else is open, such as a menu, a suggestion or the search, `Esc` closes that first. In a chat it takes two presses.
- After a click on the PDF the keyboard is in the reader. To go on typing, click the text.
- After a jump to another page, the ink appears together with the page, not a moment before it.
- An editor window can take over the service from another one. Ink is saved for as long as one window is open.
- Pressing `E` while the Eraser is active returns to the last drawing tool.
- If a document contains text or images from Zournal++, saving in the reader does not update `_annotated.pdf`. Ctrl+S says so. Zournal++ updates it.

## 4. Test and install

```powershell
# Tests. They need Node.js. The viewer tests also need Chrome or Edge, others are skipped without Zournal++ or TeX.
cd scripts\latex-dollar-autoclose
npm ci
npm test

# Install into VS Code and Antigravity
powershell -NoProfile -ExecutionPolicy Bypass -File ..\pdf-themes\install-pdf-themes.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-dollar-autoclose.ps1
```

- `npm install` would change `package-lock.json`, because the version in it is older. `npm ci` leaves it as it is.
- Reload each editor window afterwards (**Developer: Reload Window**).
- Run the installer again after each update of LaTeX Workshop, because the update replaces the viewer.
- Last result: **128 of 128 tests passed**, and 179 of 179 together with `iter/templates-macros-ux`. The three older test scripts of the owner, which are not in the repository, pass as well.
- Some tests measure time, such as those for taps on Button 1. On a very busy computer one of them can fail. Repeat it then.
- The viewer tests run the real scripts in a browser without a window. The input goes through the browser, including key repeat, hovering and buttons. The PDF.js objects are replaced by small stand-ins. Set `CHROME_PATH` to choose a browser. Set `READER_SRC` to a folder with other versions of the scripts to compare.
- Alt+Enter, the outline after a jump, Esc and the service were also tested in the real VS Code 1.151 (LaTeX Workshop 10.21.1) and Antigravity (10.13.1), with both branches together, each with a temporary profile on a hidden desktop. Esc was tested with the owner's own settings as well. **All passed in both.** These were temporary scripts, which are not in the repository. They started the editor with `--remote-debugging-port` and sent mouse and keys through it:

| Subject | Checks in each editor |
| :--- | ---: |
| Alt+Enter in open viewers only, outline after a jump | 23 |
| Esc in the main window and in a floating one | 16 |
| Which part of the window has the keyboard, and what Esc does there | 34 |
| Esc with the keyboard in each part of the window: it leaves full screen from all but the terminal | 20 places |
| Esc in a floating window, with the page, the text or nothing in it chosen | 4 |
| Full screen on several screens | 12 |
| Another window takes over the service, also one of the other editor | 8 |

## 5. Open points

### Needs a check with the real device

The tests send input to a browser, but they cannot replace the pen and the editor window.

- Button 1: repeated taps alternate between Pen and Eraser, holding erases temporarily.
- Space: hold to pan, release returns to the tool.
- Space with a held button: zoom with a light touch, nothing while the pen hovers.
- **`F11`, then `Esc`, in both editors, with the real pen**: after a stroke on the PDF, and in a floating window on the second screen. Mouse and keyboard were tested in the real editor windows.
- Whether the outline after `Alt+Click` in Zournal++ stays long enough.
- No ghost image behind the cursor inside VS Code and Antigravity. This was checked in Chrome only.
- Whether the cursor changes at once when `E` is pressed while the pen does not move. Browsers may wait for the next movement.
- Saving a document with a lot of ink (above 100 KB) in the real viewer.

### Known limits

- **The reader cannot tell two tablets apart.** A web page does not learn which tablet a pen belongs to, so the pressure curve for older pens exists only in Zournal++. The reader depends less on pressure anyway: it changes the width between 0.68 and 1.32 times, and the thinnest line is still clearly visible.
- If the reader saves while Zournal++ has changes that are not in the file yet, Zournal++ does not overwrite the file. It marks the tab as unsaved and offers to keep both versions.
- `Esc` does not leave the full screen from the terminal. In Antigravity, the panel of the agent sometimes takes the keyboard by itself and keeps Esc, so that the editor never gets the key. A page of another extension that keeps Esc for itself does the same. `F11` or a click on the PDF helps in all three cases.
- **The installers replace what is there.** An installer that runs from a branch without these changes removes them from the editors. After the merge there is only one state to install from.

### Recommended later

Found and measured, but not changed, because the gain is small or the risk is larger than the gain.

| Subject | Today | What would have to be done |
| :--- | :--- | :--- |
| Sending ink to the service | Every change sends the ink of the whole document, 3.8 MB with 4000 strokes | Send only pages that have changed. Both sides must then agree on the state |
| Export of `_annotated.pdf` with every save | 0.35 s more for a PDF of 20 to 60 MB, in the background | A delay that depends on the size. This would change when the file is updated |
| Several editor windows | Jumps to the source and dropped files go to the window that runs the service | The windows would have to tell each other what they have open |
| Two PDFs with the same name in different folders | The extension cannot tell their viewers apart in a jump | An identifier for each viewer |
| Duration of a tap on Button 1 | Measured when the reader handles the key. If it is busy for a quarter of a second at that moment, a tap counts as holding | The time of the events (`event.timeStamp`), as in Zournal++. This is part of the code under the rule for stability above |
| Question for the theme of the editor | Every 3 s, 2 to 5 ms | A message instead. It would not reach the viewers in the other editor |
| Blocking the context menu | Registered twice at the start, without harm | One registration. The file `doq-stylus.js` is under the rule for stability above |

### Ideas

- See [TODO.md](../TODO.md) for the features that are planned.

## 6. Branches and merging

State before the merge, checked on GitHub on 30 December 2026:

| Branch | Commit | What it is |
| :--- | :--- | :--- |
| `main` | `3e06a70` | **The default branch on GitHub and the target of the merge.** |
| `feat/track2-pdf-reader-fixes` | `8359bf9` | The branch from which the reader came to `main`. **Its files are identical to those of `main`.** `main` only has four merge commits more. It is not a target. |
| `exp/claude-review` | see `git log` | All the work described here. It starts at `8359bf9` and contains it completely. It is only on the owner's computer. |
| `iter/templates-macros-ux` | `b818526` | Work of the owner and another assistant on templates, macros and snippets, extension version 1.5.2. It starts at `aa0e559` of `exp/claude-review` and does not have the later commits. It is only on the owner's computer, too, and is checked out there. |
| `feat/track3-pdf-studio-editor` | `7dbaa32` | Zournal PDF Studio, a separate experiment. Leave it alone. |

Merge `exp/claude-review` into `main` first, then `iter/templates-macros-ux`:

```bash
git fetch origin
git switch main
git merge --ff-only origin/main
git merge --no-ff exp/claude-review
git merge --squash iter/templates-macros-ux
git commit
```

- `exp/claude-review` keeps its commits, because this document refers to them. `iter/templates-macros-ux` goes in as one commit: its intermediate versions are not meant to be published. For Git it is therefore not merged. Go on from `main` on a new branch afterwards, not on that one.
- The to-do list of `iter/templates-macros-ux` still calls Esc in full screen an open error. Take that entry out with the merge.
- Both merges run without conflicts. Because the files of `main` and `8359bf9` are identical, the first one gives exactly the files of `exp/claude-review`. If there is a conflict nevertheless, somebody has added commits in the meantime. Then look at them first instead of choosing a side.
- **The installed extension needs both branches.** Installing from `exp/claude-review` alone would remove the owner's templates, macros and dictation rules from the editors, installing from `iter/templates-macros-ux` alone the fixes of the fifth and sixth batch. This has happened once, see the sixth batch.
- **Do not add to a commit:** `scripts/paz-pdf-studio/`, and the task lists `next-iteration.md` and `Workflow Iteration — Templates, Macros.md`. Avoid `git add -A`.
- After merging, run the tests and both installers (section 4) and reload the editor windows.
- Merge the companion project as well. It has no `main`: there the target is `feat/zournal-workflow`. See its handover.
