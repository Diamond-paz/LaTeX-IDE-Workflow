/* Stylus Button 1 reaches the reader as an 'E' key: a tap switches between the
   Eraser and the last drawing tool, holding it erases only while it is held. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

async function start(t, tool = 'pen') {
  const v = await openViewer(t);
  if (!v) return null;
  await v.move(500, 400, { pen: true });
  await v.evaluate(`window.__doqInkApi.setTool('${tool}')`);
  v.press = async (ms) => {
    await v.keyDown('e');
    await v.sleep(ms);
    await v.keyUp('e');
  };
  v.stroke = async () => {
    await v.down(400, 300, { pen: true });
    await v.move(430, 310, { pen: true, buttons: 1 });
    await v.up(430, 310, { pen: true });
  };
  return v;
}

test('repeated Button 1 taps alternate Pen and Eraser', async (t) => {
  const v = await start(t);
  if (!v) return;
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await v.press(i % 3 === 2 ? 280 : 60); // some presses are slow, as on a real pen
    seen.push((await v.state()).tool);
  }
  assert.deepEqual(seen, Array.from({ length: 12 }, (_, i) => (i % 2 ? 'pen' : 'eraser')));
  assert.deepEqual(v.errors, []);
});

test('taps keep alternating when strokes are made in between, and return to the highlighter too', async (t) => {
  const v = await start(t, 'highlighter');
  if (!v) return;
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await v.press(60);
    await v.stroke();
    const s = await v.state();
    assert.equal(s.shownTool, s.tool);
    seen.push(s.tool);
  }
  assert.deepEqual(seen, ['eraser', 'highlighter', 'eraser', 'highlighter', 'eraser', 'highlighter']);
});

test('holding Button 1 erases while held and restores the tool, with key repeats', async (t) => {
  const v = await start(t);
  if (!v) return;
  for (let round = 0; round < 3; round++) {
    await v.keyDown('e');
    for (let i = 0; i < 5; i++) await v.keyRepeat('e');
    assert.equal((await v.state()).tempEraser, true);
    await v.stroke();
    for (let i = 0; i < 3; i++) await v.keyRepeat('e');
    await v.keyUp('e');
    const s = await v.state();
    assert.deepEqual([s.tempEraser, s.tool, s.shownTool], [false, 'pen', 'pen']);
  }
  await v.press(500); // held without erasing: nothing changes
  assert.equal((await v.state()).tool, 'pen');
});

test('a changed or missing release does not leave the eraser latched', async (t) => {
  const v = await start(t);
  if (!v) return;

  await v.keyDown('e');
  await v.stroke();
  await v.keyDown('Control', { modifiers: 2 });
  await v.keyUp('e', { modifiers: 2 });
  await v.keyUp('Control');
  let s = await v.state();
  assert.deepEqual([s.tempEraser, s.tool], [false, 'pen']);

  await v.keyDown('e');
  await v.evaluate('window.dispatchEvent(new Event("blur"))');
  s = await v.state();
  assert.deepEqual([s.tempEraser, s.tool], [false, 'pen']);
  await v.keyRepeat('e');
  await v.keyUp('e');
  assert.equal((await v.state()).tool, 'pen');

  await v.keyDown('e'); // this release never arrives
  await v.stroke();
  await v.press(60);
  s = await v.state();
  assert.deepEqual([s.tempEraser, s.tool], [false, 'eraser']);
  await v.press(60);
  assert.equal((await v.state()).tool, 'pen');
});
