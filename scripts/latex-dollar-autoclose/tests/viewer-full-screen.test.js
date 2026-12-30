/* Esc leaves the full screen of the editor window, but only if nothing else needs the key. In the reader, the reader decides
   about that. The editor window itself is a stand-in here: the reader reports the key combination of the extension's
   keybindings to it. While the text editor has the focus, the condition of a keybinding decides. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const report = (key, keyCode) => ({ key, code: key, keyCode, ctrlKey: true, altKey: true, shiftKey: true });
const FULL_SCREEN = report('F19', 130);
const OR_MAXIMIZED = report('F20', 131);

async function openInEditor(t, { width = 'screen.width', height = 'screen.height', taskbar = 40 } = {}) {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate(`Object.defineProperty(screen, 'availHeight', { get: () => screen.height - ${taskbar} });
    window.reports = []; window.outerWidth = ${width}; window.outerHeight = ${height};
    window.parent = { postMessage: (m) => { if (m.type === 'keyboard_event') window.reports.push(m.event); } }; true`);
  v.press = async (name, extra) => { await v.keyDown(name, extra); await v.keyUp(name, extra); };
  /** How many times the reader asked to leave full screen since the last call */
  v.asked = (what = FULL_SCREEN) => v.evaluate('window.reports.splice(0)').then((all) => { for (const r of all) assert.deepEqual(r, what); return all.length; });
  return v;
}

test('Esc asks the editor to leave full screen, once for each time it is pressed', async (t) => {
  const v = await openInEditor(t);
  if (!v) return;
  await v.keyDown('Escape');
  for (let i = 0; i < 5; i++) await v.keyRepeat('Escape');
  await v.keyUp('Escape');
  assert.equal(await v.asked(), 1);
  for (const modifiers of [1, 2, 8]) await v.press('Escape', { modifiers });
  assert.equal(await v.asked(), 0);
  // With each of the tools, and after a stroke and a drag
  for (const tool of ['pen', 'highlighter', 'eraser']) {
    await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
    await v.press('Escape');
    assert.equal(await v.asked(), 1, tool);
  }
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.down(400, 300, { pen: true });
  await v.move(420, 320, { pen: true, buttons: 1 });
  await v.up(420, 320, { pen: true });
  await v.press('Escape');
  assert.equal(await v.asked(), 1);
  assert.deepEqual(v.errors, []);
});

test('in a window that does not cover the screen Esc stays what it is', async (t) => {
  // Maximized, with a taskbar at the side or at the bottom
  const v = await openInEditor(t, { width: 'screen.width - 62' });
  if (!v) return;
  await v.press('Escape');
  await v.evaluate('window.outerWidth = screen.width; window.outerHeight = screen.height - 40');
  await v.press('Escape');
  await v.evaluate('window.outerHeight = screen.height; window.parent = window; true');
  await v.press('Escape');
  assert.equal(await v.asked(), 0);
});

test('without a taskbar the reader says that the window may only be maximized', async (t) => {
  const v = await openInEditor(t, { taskbar: 0 });
  if (!v) return;
  await v.press('Escape');
  assert.equal(await v.asked(OR_MAXIMIZED), 1);
});

test('Esc closes what is open first, the next one leaves full screen', async (t) => {
  const v = await openInEditor(t);
  if (!v) return;
  const first = async (what) => {
    await v.press('Escape');
    assert.equal(await v.asked(), 0, `${what}: the first Esc is for it`);
  };
  const next = async (what) => {
    await v.press('Escape');
    assert.equal(await v.asked(), 1, `${what}: the next one leaves full screen`);
  };

  await v.evaluate("window.__doqInkApi.setTool('pen', true)");
  assert.equal((await v.state()).popover, true);
  await first('pen menu');
  assert.equal((await v.state()).popover, false);
  await next('pen menu');

  await v.evaluate("document.getElementById('doqThemePopover').hidden = false");
  await first('theme menu');
  assert.equal(await v.evaluate("document.getElementById('doqThemePopover').hidden"), true);
  await next('theme menu');

  // A dialog, closed by the browser
  await v.evaluate("document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'dlg', innerHTML: '<button>OK</button>' })).showModal()");
  await first('dialog');
  assert.equal(await v.evaluate("document.getElementById('dlg').open"), false);
  await next('dialog');

  // PDF.js: search bar, menu, editing
  for (const [on, off] of [
    ['findBar = { opened: true }', 'findBar.opened = false'],
    ['secondaryToolbar = { isOpen: true }', 'secondaryToolbar.isOpen = false'],
    ['pdfViewer.isInPresentationMode = true', 'pdfViewer.isInPresentationMode = false'],
    ['pdfViewer.annotationEditorMode = 3', 'pdfViewer.annotationEditorMode = 0'],
  ]) {
    await v.evaluate(`PDFViewerApplication.${on}; true`);
    await first(on);
    await v.evaluate(`PDFViewerApplication.${off}; true`);
    await next(on);
  }

  // Such as the page number
  await v.evaluate("document.getElementById('field').focus()");
  await first('text field');
  assert.notEqual(await v.evaluate('document.activeElement.id'), 'field');
  await next('text field');
  assert.deepEqual(v.errors, []);
});

test('Esc does not leave full screen while something is drawn or dragged', async (t) => {
  const v = await openInEditor(t);
  if (!v) return;
  for (const [what, options, prepare] of [
    ['stroke with the pen', { pen: true }, "window.__doqInkApi.setTool('pen')"],
    ['stroke with the mouse', {}, "window.__doqInkApi.setTool('highlighter')"],
    ['drag with the hand', {}, 'window.__doqInkApi.exitInk()'],
  ]) {
    await v.evaluate(`${prepare}; true`);
    await v.down(400, 300, options);
    await v.move(400, 260, { ...options, buttons: 1 });
    await v.press('Escape');
    assert.equal(await v.asked(), 0, what);
    await v.up(400, 260, options);
    await v.press('Escape');
    assert.equal(await v.asked(), 1, `after the ${what}`);
  }
  await v.keyDown('space');
  await v.press('Escape');
  assert.equal(await v.asked(), 0, 'Space is held');
  await v.keyUp('space');
  await v.press('Escape');
  assert.equal(await v.asked(), 1);
});

test('the extension has keybindings for what the reader reports, only for full screen', () => {
  const { keybindings } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes;
  const pressed = (r) => ['ctrl', 'alt', 'shift'].filter((m) => r[`${m}Key`]).concat(r.key.toLowerCase()).join('+');
  const fsKeys = keybindings.filter((k) => k.key === pressed(FULL_SCREEN) || k.key === pressed(OR_MAXIMIZED));
  assert.deepEqual(fsKeys.map((k) => [k.key, k.command, k.when]), [
    [pressed(FULL_SCREEN), 'workbench.action.toggleFullScreen', 'isFullscreen && !isAuxiliaryWindowFocusedContext'],
    [pressed(FULL_SCREEN), 'paz-local.exitFullScreenCompact', 'isAuxiliaryWindowFocusedContext'],
    [pressed(OR_MAXIMIZED), 'workbench.action.toggleFullScreen', 'isFullscreen && !isAuxiliaryWindowFocusedContext'],
    [pressed(OR_MAXIMIZED), 'paz-local.exitFullScreenCompact', 'isAuxiliaryWindowFocusedContext && isCompactTitleBar'],
  ]);
});

test('a press on the page gives the reader the keyboard, also where PDF.js keeps the press to itself', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  // The browser of the test has one page, which always has the focus. In the editor the text can have it instead.
  await v.evaluate(`window.focused = 0; window.focus = () => { window.focused++; }; window.hadFocus = false;
    document.hasFocus = () => window.hadFocus;
    document.getElementById('viewerContainer').addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); }, true); true`);
  const presses = () => v.evaluate('window.focused');
  await v.down(400, 300);
  assert.equal(await presses(), 1, 'at the start of the press, so that keys during a drag arrive as well');
  await v.move(400, 260, { buttons: 1 });
  await v.up(400, 260);
  assert.equal(await presses(), 1);
  await v.down(400, 300, { pen: true });
  await v.up(400, 300, { pen: true });
  assert.equal(await presses(), 2, 'with a pen');
  await v.evaluate('window.hadFocus = true');
  await v.down(400, 300);
  await v.up(400, 300);
  assert.equal(await presses(), 2, 'not if it has the focus already');
  assert.deepEqual(v.errors, []);
});

test('Esc in the text leaves full screen, unless the text editor has another use for it', () => {
  const { keybindings } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes;
  const [escape, ...others] = keybindings.filter((k) => /(^|\+)escape$/.test(k.key));
  assert.deepEqual(others, []);
  assert.deepEqual([escape.key, escape.command], ['escape', 'workbench.action.toggleFullScreen']);
  // Only terms that all have to be true, so that a list of the contexts is enough to evaluate the condition
  assert.match(escape.when, /^!?[\w.]+( && !?[\w.]+)*$/);
  const applies = (contexts) => escape.when.split(' && ').every((term) => (term[0] === '!' ? !contexts.includes(term.slice(1)) : contexts.includes(term)));
  const text = ['isFullscreen', 'editorTextFocus'];
  assert.ok(applies(text));
  assert.ok(!applies(['editorTextFocus']), 'a normal or maximized window: Esc must not turn full screen on');
  assert.ok(!applies(['isFullscreen']), 'the focus is somewhere else, such as in the reader, which decides on its own');
  assert.ok(!applies([...text, 'isAuxiliaryWindowFocusedContext']), 'a floating window: the command would be for that one');
  for (const use of [
    'editorHasSelection', 'editorHasMultipleSelections', 'inSnippetMode', 'suggestWidgetVisible', 'inlineSuggestionVisible',
    'antigravity.customCompletionShown', 'parameterHintsVisible', 'findWidgetVisible', 'renameInputVisible',
    'codeActionMenuVisible', 'referenceSearchVisible', 'inlineChatVisible', 'notificationToastsVisible', 'inZenMode', 'vim.active',
  ]) assert.ok(!applies([...text, use]), use);
});
