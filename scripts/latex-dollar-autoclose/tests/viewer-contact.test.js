/* Tools that are called with a stylus button work from the moment the tip
   touches, at any pressure, and never while the pen only hovers. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const PEN = { pen: true };
const DOWN = { pen: true, force: 0 };
const DRAG = { pen: true, buttons: 1, force: 0 };

/** Counts zoom steps, and shows the strokes of page 1 through the undo toasts */
async function start(t) {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate(`window.zoomed = 1; Object.assign(PDFViewerApplication.pdfViewer, { pdfDocument: {},
    updateScale({ scaleFactor }) { window.zoomed *= scaleFactor; this.currentScale *= scaleFactor; } })`);
  v.zoom = () => v.evaluate('window.zoomed');
  v.up60 = async (y, o) => {
    for (let i = 1; i <= 12; i++) await v.move(430, y - 5 * i, o);
    await v.frames();
  };
  v.line = async (y, o = DOWN, d = DRAG) => {
    await v.down(330, y, o);
    for (let x = 340; x <= 520; x += 12) await v.move(x, y, d);
    await v.up(520, y, PEN);
  };
  // Dark pixels of the committed ink in a small box
  v.ink = (x, y, w = 40, h = 40) => v.evaluate(`(() => { let n = 0; for (const c of document.querySelectorAll('.page[data-page-number="1"] canvas.doq-ink-canvas')) {
    const r = c.getBoundingClientRect(), s = c.width / r.width, d = c.getContext('2d').getImageData((${x - w / 2} - r.left) * s, (${y - h / 2} - r.top) * s, ${w} * s, ${h} * s).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; } return n; })()`);
  return v;
}

test('holding Button 1 erases with contact at pressure 0, not while hovering', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.line(300, { pen: true }, { pen: true, buttons: 1 });
  assert.ok(await v.ink(430, 300) > 50, 'a stroke to erase');
  await v.move(430, 340, PEN);
  await v.keyDown('e');
  await v.up60(340, PEN);
  await v.sleep(250);
  await v.up60(340, PEN);
  assert.ok(await v.ink(430, 300) > 50, 'hovering erases nothing');
  await v.down(430, 340, DOWN);
  await v.up60(340, DRAG);
  assert.equal(await v.ink(430, 300), 0);
  await v.up(430, 280, PEN);
  await v.keyUp('e');
  const s = await v.state();
  assert.deepEqual([s.tempEraser, s.tool], [false, 'pen']);
  assert.deepEqual(v.errors, []);
});

test('Button 1 a moment after the tip: the stroke that just began erases instead, a longer one stays', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.line(300, { pen: true }, { pen: true, buttons: 1 });
  await v.down(430, 340, DOWN);
  await v.keyDown('e');
  await v.up60(340, DRAG);
  await v.up(430, 280, PEN);
  await v.keyUp('e');
  assert.equal(await v.ink(430, 300), 0, 'erased');
  assert.equal(await v.ink(430, 335), 0, 'no dot is left');
  assert.equal((await v.state()).tool, 'pen');

  await v.down(330, 300, { pen: true });
  for (let x = 340; x <= 430; x += 6) await v.move(x, 300, { pen: true, buttons: 1 });
  await v.keyDown('e');
  await v.move(500, 300, { pen: true, buttons: 1 });
  await v.up(500, 300, PEN);
  await v.keyUp('e');
  assert.ok(await v.ink(430, 300) > 50, 'the long stroke is kept');
});

test('the Eraser and the Highlighter do not depend on pressure', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('highlighter')");
  const widths = [];
  for (const [i, force] of [0, 0.02, 0.5, 1].entries()) {
    const y = 200 + i * 90;
    await v.line(y, { pen: true, force }, { pen: true, buttons: 1, force });
    widths.push(await v.ink(430, y, 10, 80));
  }
  assert.ok(widths[0] > 100 && widths.every((w) => w === widths[0]), widths.join(' '));
  await v.evaluate("window.__doqInkApi.setTool('eraser')");
  await v.move(430, 330, PEN);
  await v.up60(330, PEN);
  assert.ok(await v.ink(430, 290) > 0, 'hovering');
  await v.down(430, 330, DOWN);
  await v.up60(330, DRAG);
  await v.up(430, 270, PEN);
  assert.equal(await v.ink(430, 290), 0);
});

test('Space + Button 1 is the Magnifying Glass, and the page follows the tip again after it', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.move(430, 400, PEN);
  await v.keyDown('space');
  await v.keyDown('e');
  assert.equal((await v.state()).tempEraser, false);
  await v.up60(400, PEN);
  assert.equal(await v.zoom(), 1, 'hovering does not zoom');
  await v.down(430, 400, DOWN);
  await v.up60(400, DRAG);
  const z = await v.zoom();
  assert.ok(z > 1.1, `zoomed ${z}`);
  await v.keyUp('e');
  const y0 = (await v.state()).scrollY;
  await v.up60(340, DRAG);
  let s = await v.state();
  assert.equal(await v.zoom(), z);
  assert.deepEqual([s.zooming, s.grabbing, s.scrollY > y0 + 20], [false, true, true]);
  await v.keyDown('e');
  await v.up60(280, DRAG);
  assert.ok(await v.zoom() > z, 'and once more');
  await v.up(430, 220, PEN);
  await v.keyUp('e');
  await v.keyUp('space');
  s = await v.state();
  assert.deepEqual([s.zooming, s.grabbing, s.spacePan, s.tool, s.tempEraser], [false, false, false, 'pen', false]);
  assert.equal(await v.ink(430, 340, 60, 200), 0, 'nothing was drawn');
});

test('Button 2 zooms once the tip touches; the right button of a mouse alone does not', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  await v.move(430, 400, PEN);
  // A driver that sends the button as the right button of a mouse
  await v.down(430, 400, { button: 'right', buttons: 2 });
  await v.up60(400, PEN);
  assert.equal(await v.zoom(), 1);
  await v.down(430, 400, DOWN);
  await v.up60(400, DRAG);
  const z = await v.zoom();
  assert.ok(z > 1.1, `zoomed ${z}`);
  await v.up(430, 340, { button: 'right' });
  await v.up60(340, DRAG);
  assert.equal(await v.zoom(), z);
  await v.up(430, 280, PEN);
  // A pen that reports its second button itself
  await v.down(430, 400, { pen: true, button: 'right', buttons: 2, force: 0 });
  await v.up60(400, { pen: true, buttons: 2 });
  await v.up(430, 340, { pen: true, button: 'right' });
  const z2 = await v.zoom();
  assert.ok(z2 > z);
  assert.equal(await v.ink(430, 340, 60, 200), 0, 'nothing was drawn');
  await v.sleep(1600);
  await v.down(430, 400, { button: 'right', buttons: 2 });
  await v.up60(400, { buttons: 2 });
  await v.up(430, 340, { button: 'right' });
  assert.equal(await v.zoom(), z2);
  assert.equal((await v.state()).zooming, false);
});

test('a line drawn with Shift is as wide as the brush', async (t) => {
  const v = await start(t);
  if (!v) return;
  for (const tool of ['pen', 'highlighter']) {
    await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
    const y = tool === 'pen' ? 200 : 400;
    for (const [i, modifiers] of [0, 8].entries()) {
      await v.down(330, y + 80 * i, { modifiers });
      for (let x = 340; x <= 520; x += 12) await v.move(x, y + 80 * i, { buttons: 1, modifiers });
      await v.up(520, y + 80 * i, { modifiers });
    }
    const [free, straight] = [await v.ink(430, y, 10, 70), await v.ink(430, y + 80, 10, 70)];
    assert.ok(free > 0 && Math.abs(free - straight) <= free * 0.05, `${tool}: ${free} ${straight}`);
  }
});
