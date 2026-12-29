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

test('the circle of the eraser has the colors of the theme and the size of what it erases', async (t) => {
  const v = await openViewer(t);
  if (!v) return;
  await v.evaluate("window.__doqInkApi.setTool('eraser')");
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const c = await v.evaluate(`(async () => {
      const css = getComputedStyle(document.elementFromPoint(450, 300)).cursor;
      const [, url, density, x, y] = css.match(/url\\("([^"]+)"\\) ([\\d.]+)(?:x|dppx)[^)]*\\) (\\d+) (\\d+)/);
      const img = new Image(); img.src = url; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
      const d = Number(density), at = (px, py) => [...g.getImageData(Math.round(px * d), Math.round(py * d), 1, 1).data];
      return { theme: document.documentElement.dataset.doqTheme, colors: window.__doqThemeColors(), density: d, dpr: devicePixelRatio, w: img.width / d, x: Number(x), ring: at(Number(x) - 16, Number(y)), inside: at(Number(x) - 8, Number(y)) };
    })()`);
    seen.push(c.theme);
    const fg = [1, 3, 5].map((k) => parseInt(c.colors.fg.slice(k, k + 2), 16));
    assert.ok(fg.every((n, k) => Math.abs(n - c.ring[k]) < 40) && c.ring[3] > 240, `${c.theme}: ${c.ring} for ${fg}`);
    assert.deepEqual([c.inside[3], c.x, c.w, c.density], [0, 20, 40, c.dpr], c.theme);
    await v.keyDown('t');
    await v.keyUp('t');
    await v.frames();
  }
  assert.equal(new Set(seen).size, 6);
});
