/* Esc leaves the full screen of the editor window, but only if nothing else needs the key. In the reader, the reader decides
   about that. The editor window itself is a stand-in here: the reader reports the key combination of the extension's
   keybindings to it. While the keyboard is somewhere else in the window, the conditions of the keybindings decide. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const report = (key, keyCode) => ({ key, code: key, keyCode, ctrlKey: true, altKey: true, shiftKey: true });
const FULL_SCREEN = report('F19', 130);
const OR_MAXIMIZED = report('F20', 131);
const FOR_READER = report('F21', 132);

async function openInEditor(t, { width = 'screen.width', height = 'screen.height', taskbar = 40 } = {}) {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate(`Object.defineProperty(screen, 'availHeight', { get: () => screen.height - ${taskbar} });
    window.reports = []; window.announced = []; window.outerWidth = ${width}; window.outerHeight = ${height};
    window.parent = { postMessage: (m) => { if (m.type === 'keyboard_event') (m.event.key === 'F21' ? window.announced : window.reports).push(m.event); } }; true`);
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

test('the reader announces each Esc on which it decides, and leaves the others to the editor', async (t) => {
  const v = await openInEditor(t);
  if (!v) return;
  const announced = () => v.evaluate('window.announced.splice(0)');
  await v.keyDown('Escape');
  await v.keyRepeat('Escape');
  await v.keyUp('Escape');
  assert.deepEqual(await announced(), [FOR_READER, FOR_READER], 'also while it is held');
  await v.evaluate("window.__doqInkApi.setTool('pen', true)");
  await v.press('Escape');
  assert.equal((await announced()).length, 1, 'also if it is for a menu');
  await v.evaluate("window.outerWidth = 700; window.__doqInkApi.exitInk(); window.__doqInkApi.setTool('pen', true)");
  await v.press('Escape');
  assert.equal((await announced()).length, 1, 'a menu, in a normal window');
  await v.evaluate('window.__doqInkApi.exitInk()');
  await v.press('Escape');
  assert.deepEqual(await announced(), [], 'the page may not know yet that the window is in full screen, but the editor does');
  await v.press('Escape', { modifiers: 2 });
  await v.press('b');
  assert.deepEqual(await announced(), [], 'no other key');
});

const manifest = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes;
/** Evaluates a condition of a keybinding: names, ==, =~, !, &&, || and parentheses */
function applies(when, contexts) {
  const js = when.replace(/([\w.-]+) =~ \/(.*?)\/(\w*)|[\w.-]+/g, (all, name, re, flags) =>
    (re === undefined ? `Boolean(c[${JSON.stringify(all)}])` : `/${re}/${flags}.test(c[${JSON.stringify(name)}] || '')`));
  return new Function('c', `return ${js}`)(contexts);
}
/** The keybinding that gets Esc. Later ones win, but there must never be two that do different things. */
function escape(contexts) {
  const c = Object.fromEntries(Object.entries(contexts).map(([k, x]) => [k, x]));
  const hits = manifest().keybindings.filter((k) => /(^|\+)escape$/.test(k.key) && applies(k.when, c)).map((k) => [k.command, k.args].filter(Boolean).join(' '));
  assert.ok(new Set(hits).size <= 1, hits.join(', '));
  return hits[0] || null;
}
const MAIN = { isFullscreen: true };
const FLOATING = { isFullscreen: false, isAuxiliaryWindowFocusedContext: true, 'paz-local.floatingFullScreen': true };
const TEXT = { editorTextFocus: true, inputFocus: true, isCompactTitleBar: true };
const TOGGLE = 'workbench.action.toggleFullScreen';
const LEAVE = 'paz-local.leaveFullScreen';

test('Esc leaves full screen wherever the keyboard is in the window', () => {
  assert.equal(escape({ ...MAIN, ...TEXT }), TOGGLE, 'text');
  assert.equal(escape(MAIN), LEAVE, 'nothing has the focus');
  assert.equal(escape({ ...MAIN, activeWebviewPanelId: 'latex-workshop-pdf' }), LEAVE, 'the PDF is active, but does not have the focus');
  assert.equal(escape({ ...MAIN, listFocus: true, listHasSelectionOrFocus: true, filesExplorerFocus: true, focusedView: 'workbench.explorer.fileView' }), LEAVE, 'file list');
  assert.equal(escape({ ...MAIN, inputFocus: true, searchInputBoxFocus: true, searchViewletVisible: true }), LEAVE, 'search field');
  assert.equal(escape({ ...MAIN, ...TEXT, inChatInput: true, inChat: true, chatInAgentSessionProjection: false }) !== null, true, 'chat of the editor');
  for (const chat of [{ focusedView: 'claudeVSCodeSidebarSecondary' }, { focusedView: 'antigravity.panel' }, { activeWebviewPanelId: 'claudeVSCodePanel' }]) {
    assert.equal(escape({ ...MAIN, ...chat }), `${LEAVE} twice`, JSON.stringify(chat));
  }
  assert.equal(escape({ ...MAIN, ...TEXT, activeWebviewPanelId: 'claudeVSCodePanel' }), TOGGLE);
  assert.equal(escape({ ...FLOATING, ...TEXT }), `${LEAVE} floating`);
  assert.equal(escape(FLOATING), `${LEAVE} floating`);
});

test('Esc never turns full screen on, and other uses of the key come first', () => {
  for (const where of [{}, TEXT, { listFocus: true }, { focusedView: 'antigravity.panel' }, { activeWebviewPanelId: 'latex-workshop-pdf' }]) {
    assert.equal(escape(where), null, 'a normal or maximized window');
    assert.equal(escape({ ...where, isAuxiliaryWindowFocusedContext: true, isFullscreen: true }), null, 'a floating window in front of a full one');
    assert.equal(escape({ ...where, isAuxiliaryWindowFocusedContext: true, isCompactTitleBar: true }), null, 'a compact floating window');
  }
  for (const use of [
    'editorHasSelection', 'editorHasMultipleSelections', 'inSnippetMode', 'suggestWidgetVisible', 'inlineSuggestionVisible',
    'antigravity.customCompletionShown', 'parameterHintsVisible', 'findWidgetVisible', 'renameInputVisible',
    'codeActionMenuVisible', 'referenceSearchVisible', 'inlineChatVisible', 'notificationToastsVisible', 'inZenMode', 'vim.active',
  ]) for (const window of [MAIN, FLOATING]) assert.equal(escape({ ...window, ...TEXT, [use]: true }), null, use);
  for (const use of [
    'inQuickInput', 'inQuickOpen', 'inputFocus', 'terminalFocus', 'terminalFocusInAny', 'treeFindOpen', 'explorerResourceCut', 'searchState',
    'webviewFindWidgetVisible', 'statusBarFocused', 'breadcrumbsActive', 'antigravity.agentRunning', 'notificationToastsVisible',
    'notificationCenterVisible', 'inZenMode', 'editorPartModal',
  ]) for (const window of [MAIN, FLOATING]) for (const chat of [{}, { focusedView: 'antigravity.panel' }]) assert.equal(escape({ ...window, ...chat, [use]: true }), null, use);
});

test('the commands behind Esc: once for a key that is held, twice in a chat, not for a key of the reader', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'extension.js'), 'utf8');
  const part = source.slice(source.indexOf('  let floatingFullScreen = false;'), source.indexOf('  context.subscriptions.push(groupsClosed'));
  let now = 10_000;
  const ran = [];
  const commands = new Map();
  let closed;
  const vscode = {
    commands: {
      registerCommand: (name, f) => { commands.set(name, f); return {}; },
      executeCommand: async (name, ...args) => { ran.push([name, ...args].join(' ')); return commands.get(name)?.(...args); },
    },
    window: { tabGroups: { onDidChangeTabGroups: (f) => { closed = f; return {}; } } },
  };
  new Function('vscode', 'Date', part)(vscode, { now: () => now });
  const press = (after, ...args) => { now += after; ran.length = 0; commands.get(LEAVE)(...args); return ran.slice(); };

  assert.deepEqual(press(0), [TOGGLE]);
  assert.deepEqual(press(30), [], 'held');
  assert.deepEqual(press(2000), [TOGGLE]);
  now += 2000;
  commands.get('paz-local.escIsForReader')();
  assert.deepEqual(press(5), [], 'the copy of a key that the reader got');
  assert.deepEqual(press(100), [TOGGLE], 'only that one');
  assert.deepEqual(press(2000, 'twice'), []);
  assert.deepEqual(press(1500, 'twice'), [], 'too slow');
  assert.deepEqual(press(300, 'twice'), [TOGGLE]);
  assert.deepEqual(press(2000, 'floating').slice(0, 1), ['paz-local.exitFullScreenCompact']);
  // The condition for a floating window: only while it is in full screen
  const last = () => ran.filter((r) => r.startsWith('setContext')).pop();
  closed({ closed: [{}] });
  ran.length = 0;
  return commands.get('paz-local.enterFullScreenCompact')().then(() => {
    assert.equal(last(), 'setContext paz-local.floatingFullScreen true');
    closed({ closed: [] });
    assert.equal(last(), 'setContext paz-local.floatingFullScreen true');
    closed({ closed: [{}] });
    assert.equal(last(), 'setContext paz-local.floatingFullScreen false', 'the window was closed');
  });
});
