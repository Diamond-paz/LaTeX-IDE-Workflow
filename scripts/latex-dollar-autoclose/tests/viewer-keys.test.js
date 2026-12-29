/* Keys without modifier: X shows the sidebar, C goes through the four main
   colors, B through the brush sizes. They are text wherever something is typed. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const press = async (v, name) => {
  await v.keyDown(name);
  await v.keyUp(name);
};
const sizes = (v) => v.evaluate("JSON.parse(localStorage.getItem('doq-ink-brush-sizes-v1') || '{\"pen\":1,\"highlighter\":1,\"eraser\":1}')");
const colorOf = (v, tool) => v.evaluate(`(() => { window.__doqInkApi.setTool('${tool}');
  return document.querySelector('#doqPenPopover [data-ink-color-id].active').dataset.inkColorId; })()`);

test('X toggles the sidebar, C no longer does', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  await press(v, 'x');
  await press(v, 'x');
  await press(v, 'c');
  assert.equal(await v.evaluate('window.sidebarClicks'), 2);
  assert.deepEqual(v.errors, []);
});

test('C goes through black, red, blue and yellow, for pen and highlighter apart, without the menu', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  const seen = {};
  for (const tool of ['pen', 'highlighter']) {
    seen[tool] = [await colorOf(v, tool)];
    for (let i = 0; i < 4; i++) {
      await press(v, 'c');
      assert.equal((await v.state()).popover, false);
      seen[tool].push(await colorOf(v, tool));
    }
  }
  assert.deepEqual(seen.pen, ['ink', 'red', 'blue', 'yellow', 'ink']);
  assert.deepEqual(seen.highlighter, ['yellow', 'ink', 'red', 'blue', 'yellow']);

  await v.evaluate("window.__doqInkApi.setTool('eraser')");
  await press(v, 'c');
  assert.equal((await v.state()).tool, 'eraser');
  assert.equal(await colorOf(v, 'pen'), 'ink');

  // A color from the menu that is not one of the four: C goes on with the first of them
  await v.evaluate("document.querySelector('[data-ink-color-id=green]').click()");
  await press(v, 'c');
  assert.equal(await colorOf(v, 'pen'), 'ink');
});

test('B goes through the brush sizes of the active tool only, and the next stroke has the new width', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await press(v, 'b');
    seen.push(await sizes(v));
  }
  assert.deepEqual(seen.map((s) => s.pen), [2, 0, 1]);
  assert.ok(seen.every((s) => s.highlighter === 1 && s.eraser === 1));
  await v.evaluate("window.__doqInkApi.setTool('eraser')");
  await press(v, 'b');
  await v.evaluate("window.__doqInkApi.setTool('highlighter')");
  await press(v, 'b');
  await press(v, 'b');
  assert.deepEqual(await sizes(v), { pen: 1, highlighter: 0, eraser: 2 });
  assert.equal((await v.state()).popover, false);
});

test('in text fields and in the stylus settings the keys do nothing to the page', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen'); document.getElementById('field').focus()");
  const before = await sizes(v);
  for (const k of ['x', 'c', 'b', 'e', 'h']) {
    await v.keyDown(k, { text: k, type: 'keyDown' });
    await v.keyUp(k);
  }
  assert.equal(await v.evaluate("document.getElementById('field').value"), 'xcbeh');
  await v.evaluate(`(() => { const m = document.getElementById('doqStylusModal'); m.hidden = false; m.querySelector('button').focus(); })()`);
  for (const k of ['x', 'c', 'b', 'h']) await press(v, k);
  assert.deepEqual(await sizes(v), before);
  assert.equal(await v.evaluate('window.sidebarClicks || 0'), 0);
  assert.equal(await colorOf(v, 'pen'), 'ink');
  const s = await v.state();
  assert.deepEqual([s.ink, s.tool], [true, 'pen']);
});
