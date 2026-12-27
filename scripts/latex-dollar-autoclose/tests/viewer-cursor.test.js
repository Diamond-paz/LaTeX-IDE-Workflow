/* Every tool has one cursor image, the browser's own. An element that follows
   the pointer lags behind it and looks like a ghost of the cursor. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const cursorAt = (x, y) => `getComputedStyle(document.elementFromPoint(${x}, ${y})).cursor`;

test('nothing in the page follows the pen', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  for (const tool of ['pen', 'eraser', 'highlighter']) {
    await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
    await v.frames();
    await v.evaluate(`window.__changes = []; window.__watch?.disconnect();
      window.__watch = new MutationObserver((l) => l.forEach((m) => { if (!m.target.closest('.page') && (m.type === 'childList' || m.attributeName === 'style')) window.__changes.push(m.type + ' ' + (m.target.id || m.target.tagName)); }));
      window.__watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true })`);
    for (let i = 0; i < 12; i++) await v.move(400 + i * 9, 300 + i * 5, { pen: true });
    await v.frames();
    assert.deepEqual(await v.evaluate('window.__changes'), [], `${tool} hover`);
    await v.down(400, 300, { pen: true });
    for (let i = 0; i < 6; i++) await v.move(400 + i * 9, 300, { pen: true, buttons: 1 });
    await v.frames();
    assert.deepEqual(await v.evaluate('window.__changes'), [], `${tool} contact`);
    await v.up(445, 300, { pen: true });
  }
  assert.deepEqual(v.errors, []);
});

test('the cursor shows the active tool, the temporary eraser and the Hand', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  const seen = {};
  for (const tool of ['pen', 'eraser', 'highlighter']) {
    await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
    seen[tool] = await v.evaluate(cursorAt(450, 300));
    assert.match(seen[tool], /^(-webkit-)?image-set\(url\("data:image\/png/);
  }
  assert.equal(new Set(Object.values(seen)).size, 3);

  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.keyDown('e');
  assert.equal(await v.evaluate(cursorAt(450, 300)), seen.eraser);
  await v.keyDown('space');
  assert.equal(await v.evaluate(cursorAt(450, 300)), 'grab');
  await v.keyUp('space');
  await v.sleep(450);
  await v.keyUp('e');
  assert.equal(await v.evaluate(cursorAt(450, 300)), seen.pen);
});
