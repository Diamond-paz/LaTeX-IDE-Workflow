/* Only the pen or the mouse ends a stroke. A click on the page gives the reader the keyboard focus, and a panel of the editor or
   another program can take it back while something is being drawn. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const PEN = { pen: true };
const DRAG = { pen: true, buttons: 1 };
const FOCUS_LOST = 'window.dispatchEvent(new Event("blur"))';

async function start(t, tool = 'pen') {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
  v.drag = async (x1, x2, y, o = DRAG) => { for (let x = x1; x <= x2; x += 10) await v.move(x, y, o); };
  // Dark pixels of the finished strokes of page 1 in a small box
  v.ink = (x, y) => v.evaluate(`(() => { let n = 0; for (const c of document.querySelectorAll('.page[data-page-number="1"] canvas.doq-ink-canvas')) {
    const r = c.getBoundingClientRect(), s = c.width / r.width, d = c.getContext('2d').getImageData((${x} - 15 - r.left) * s, (${y} - 15 - r.top) * s, 30 * s, 30 * s).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; } return n; })()`);
  v.drawing = () => v.evaluate('window.__doqInkApi.isDrawing()');
  return v;
}

for (const [name, down, drag, up] of [['pen', PEN, DRAG, PEN], ['mouse', {}, { buttons: 1 }, {}]]) {
  test(`a stroke with the ${name} goes on when the reader loses the keyboard focus`, async (t) => {
    const v = await start(t);
    if (!v) return;
    await v.down(300, 300, down);
    await v.drag(310, 400, 300, drag);
    await v.evaluate(FOCUS_LOST);
    assert.equal(await v.drawing(), true);
    await v.drag(410, 520, 300, drag);
    await v.up(520, 300, up);
    assert.ok(await v.ink(330, 300) > 20, 'the part before');
    assert.ok(await v.ink(490, 300) > 20, 'the part after');
    assert.equal((await v.evaluate('window.__doqInkApi.getActiveState()')).hasUnsavedChanges, true, 'it will be saved');
    await v.evaluate('window.__doqInkApi.undo()');
    assert.deepEqual([await v.ink(330, 300), await v.ink(490, 300)], [0, 0], 'it is one stroke');
    assert.deepEqual(v.errors, []);
  });
}

test('erasing goes on, too, and one undo brings everything back', async (t) => {
  const v = await start(t);
  if (!v) return;
  for (const x of [330, 490]) {
    await v.down(x, 260, PEN);
    for (let y = 270; y <= 340; y += 10) await v.move(x, y, DRAG);
    await v.up(x, 340, PEN);
  }
  await v.evaluate("window.__doqInkApi.setTool('eraser')");
  await v.down(300, 300, PEN);
  await v.drag(310, 400, 300);
  await v.evaluate(FOCUS_LOST);
  await v.drag(410, 520, 300);
  await v.up(520, 300, PEN);
  assert.deepEqual([await v.ink(330, 300), await v.ink(490, 300)], [0, 0]);
  await v.evaluate('window.__doqInkApi.undo()');
  assert.ok(await v.ink(330, 300) > 20 && await v.ink(490, 300) > 20);
  assert.deepEqual(v.errors, []);
});

test('a stroke without a reported end stays and does not follow the pen', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.down(300, 300, PEN);
  await v.drag(310, 400, 300);
  // Lifted while the screen was locked: the next thing the reader hears is that the pen hovers
  await v.drag(410, 520, 400, PEN);
  await v.frames();
  assert.equal(await v.drawing(), false);
  assert.ok(await v.ink(330, 300) > 20, 'the stroke is there');
  assert.equal(await v.ink(490, 400), 0, 'hovering draws nothing');

  // Or that it touches again
  await v.down(300, 500, PEN);
  await v.drag(310, 400, 500);
  await v.down(300, 600, PEN);
  await v.drag(310, 400, 600);
  await v.up(400, 600, PEN);
  assert.ok(await v.ink(330, 500) > 20 && await v.ink(330, 600) > 20, 'both strokes are there');
  assert.equal(await v.drawing(), false);
  assert.deepEqual(v.errors, []);
});
