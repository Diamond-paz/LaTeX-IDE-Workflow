/* Holding Space is a temporary Hand tool: it pans only while the key is held
   and always gives back the tool that was active before. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const START = 500;

async function start(t) {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate("window.__doqInkApi.setTool('pen')");
  v.reset = () => v.evaluate(`document.getElementById('viewerContainer').scrollTop = ${START}`);
  /** Scroll position once nothing has moved for a while. */
  v.settledY = async () => {
    await v.sleep(450);
    return Math.round((await v.state()).scrollY);
  };
  await v.reset();
  return v;
}

for (const pen of [false, true]) {
  const o = { pen };
  const kind = pen ? 'pen' : 'mouse';

  test(`${kind}: releasing Space ends the pan at once and gives the tool back`, async (t) => {
    const v = await start(t);
    if (!v) return;
    await v.move(500, 500, o);
    await v.keyDown('space');
    for (let i = 0; i < 4; i++) await v.keyRepeat('space');
    assert.equal((await v.state()).spacePan, true);
    await v.down(500, 500, o);
    await v.move(500, 460, { ...o, buttons: 1 });
    await v.keyRepeat('space');
    await v.move(500, 420, { ...o, buttons: 1 });
    await v.frames();
    const panned = await v.state();
    assert.equal(panned.grabbing, true);
    assert.ok(panned.scrollY > START + 60, `page followed the drag (${panned.scrollY})`);

    await v.keyUp('space');
    const released = await v.state();
    assert.deepEqual([released.spacePan, released.grabbing, released.ink, released.tool], [false, false, true, 'pen']);
    await v.move(500, 300, { ...o, buttons: 1 });
    await v.up(500, 300, o);
    assert.equal(await v.settledY(), Math.round(released.scrollY), 'no movement after the release');

    // The next contact draws again
    await v.down(450, 300, o);
    assert.equal(await v.evaluate('window.__doqInkApi.isDrawing()'), true);
    await v.up(450, 300, o);
    assert.deepEqual(v.errors, []);
  });

  test(`${kind}: only a real tap scrolls, not a short hold or a tap during a stroke`, async (t) => {
    const v = await start(t);
    if (!v) return;
    await v.move(500, 420, o);
    await v.keyDown('space');
    await v.move(500, 430, o);
    await v.move(500, 470, o);
    await v.keyUp('space');
    assert.equal(await v.settledY(), START, 'short hold while moving');

    await v.down(450, 300, o);
    await v.move(460, 310, { ...o, buttons: 1 });
    await v.keyDown('space');
    await v.keyUp('space');
    assert.equal(await v.settledY(), START, 'tap during a stroke');
    await v.up(460, 310, o);

    await v.keyDown('space');
    await v.sleep(300);
    await v.keyUp('space');
    assert.equal(await v.settledY(), START, 'long hold without a drag');

    await v.keyDown('space');
    await v.keyUp('space');
    assert.ok((await v.settledY()) > START + 100, 'a plain tap still scrolls');
  });
}

test('focus loss ends the pan, and a key that is still held resumes it without a jump', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.keyDown('space');
  await v.down(500, 500);
  await v.move(500, 440, { buttons: 1 });
  await v.evaluate('window.dispatchEvent(new Event("blur"))');
  let s = await v.state();
  assert.deepEqual([s.spacePan, s.grabbing, s.tool], [false, false, 'pen']);
  await v.up(500, 440);
  await v.reset();

  await v.keyRepeat('space');
  assert.equal((await v.state()).spacePan, true);
  await v.keyUp('space');
  s = await v.state();
  assert.deepEqual([s.spacePan, s.ink, s.tool], [false, true, 'pen']);
  assert.equal(await v.settledY(), START);
});

test('Space stops a coasting page and keeps the browser from scrolling with the pen', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.keyDown('space');
  await v.down(500, 600);
  for (let y = 580; y >= 440; y -= 35) await v.move(500, y, { buttons: 1 });
  await v.up(500, 440); // released with speed: the page coasts
  await v.keyUp('space');
  await v.keyDown('space');
  const y = (await v.state()).scrollY;
  assert.equal(await v.settledY(), Math.round(y));
  assert.equal(await v.evaluate("getComputedStyle(document.getElementById('viewerContainer')).touchAction"), 'none');
  await v.keyUp('space');
});

test('Space does not end a pan made with the Hand tool, and is left alone in text fields', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.keyDown('h');
  await v.keyUp('h');
  await v.down(500, 500);
  await v.move(500, 460, { buttons: 1 });
  await v.keyDown('space');
  await v.keyUp('space');
  const s = await v.state();
  assert.deepEqual([s.grabbing, s.spacePan, s.cursorTool, s.ink], [true, false, 1, false]);
  await v.up(500, 460);

  await v.keyDown('space');
  await v.down(500, 500);
  await v.keyUp('space');
  assert.equal((await v.state()).grabbing, true, 'the Hand tool goes on with the same drag');
  await v.up(500, 500);

  await v.evaluate("document.getElementById('field').focus()");
  await v.keyDown('space');
  assert.equal((await v.state()).spacePan, false);
  await v.keyUp('space');
});
