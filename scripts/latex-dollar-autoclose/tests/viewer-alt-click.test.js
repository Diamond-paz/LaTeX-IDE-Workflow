/* Alt+Click jumps to the LaTeX source, the counterpart of Alt+Enter. LaTeX
   Workshop listens for Ctrl+Click (or a double click) on each page. */
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openViewer } = require('./viewer-browser');

const ALT = 1;
const CTRL = 2;
const SHIFT = 8;

async function start(t) {
  const v = await openViewer(t);
  if (!v) return null;
  await v.evaluate(`window.jumps = []; window.linkClicks = 0; window.keysPassedOn = [];
    document.querySelectorAll('.page').forEach((p) => { p.onclick = (e) => { if (e.ctrlKey || e.metaKey) jumps.push([p.dataset.pageNumber, e.pageX, e.pageY].join()); }; });
    const a = document.createElement('a'); a.href = '#target'; a.textContent = 'link'; a.id = 'link'; a.style.cssText = 'position:absolute;left:20px;top:20px;width:80px;height:30px';
    a.addEventListener('click', () => { linkClicks++; }); document.querySelector('.page').append(a);
    document.addEventListener('keydown', (e) => keysPassedOn.push(e.key))`);
  v.click = async (x, y, modifiers, { pen = false, to = [x, y] } = {}) => {
    await v.move(x, y, { pen, modifiers });
    await v.down(x, y, { pen, modifiers });
    if (to[0] !== x) await v.move(to[0], to[1], { pen, buttons: 1, modifiers });
    await v.up(to[0], to[1], { pen, modifiers });
  };
  v.jumps = () => v.evaluate('jumps.splice(0)');
  return v;
}

test('Alt+Click jumps with every tool, for mouse and pen, and draws nothing', async (t) => {
  const v = await start(t);
  if (!v) return;
  const tools = { hand: '__doqNavApi.switchCursorToolAndExitInk(1)', select: '__doqNavApi.switchCursorToolAndExitInk(0)', pen: "__doqInkApi.setTool('pen')", highlighter: "__doqInkApi.setTool('highlighter')", eraser: "__doqInkApi.setTool('eraser')" };
  for (const [name, code] of Object.entries(tools)) {
    await v.evaluate(`window.${code}`);
    for (const pen of [false, true]) {
      await v.click(450, 300, ALT, { pen });
      assert.deepEqual(await v.jumps(), ['1,450,300'], `${name}, ${pen ? 'pen' : 'mouse'}`);
    }
  }
  assert.equal(await v.evaluate("[...document.querySelectorAll('canvas.doq-ink-canvas')].length"), 0);
  assert.equal((await v.state()).grabbing, false);
  assert.deepEqual(v.errors, []);
});

test('Ctrl+Click, a plain click and Alt with a drag do not jump', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.click(450, 300, CTRL);
  await v.click(450, 300, 0);
  await v.click(450, 300, ALT | SHIFT);
  await v.click(450, 300, ALT, { to: [480, 300] });
  assert.deepEqual(await v.jumps(), []);
  await v.click(450, 300, ALT, { to: [452, 301] });
  assert.equal((await v.jumps()).length, 1, 'a hand that is not quite still');
});

test('on a link Alt+Click jumps instead of downloading, Ctrl+Click belongs to the link', async (t) => {
  const v = await start(t);
  if (!v) return;
  const [x, y] = await v.evaluate("(() => { const r = document.getElementById('link').getBoundingClientRect(); return [r.left + 20, r.top + 10]; })()");
  await v.click(x, y, ALT);
  assert.equal((await v.jumps()).length, 1);
  assert.equal(await v.evaluate('linkClicks'), 0);
  await v.click(x, y, CTRL);
  assert.deepEqual(await v.jumps(), []);
  assert.equal(await v.evaluate('linkClicks'), 1);
});

test('LaTeX Workshop can be set to a double click', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.evaluate("document.querySelectorAll('.page').forEach((p) => { p.onclick = null; p.ondblclick = () => jumps.push('double'); })");
  await v.click(450, 300, ALT);
  assert.deepEqual(await v.jumps(), ['double']);
});

test('the key Alt alone is not passed on to the editor window', async (t) => {
  const v = await start(t);
  if (!v) return;
  await v.keyDown('Alt', { modifiers: ALT });
  await v.keyUp('Alt');
  await v.keyDown('Control', { modifiers: CTRL });
  await v.keyUp('Control');
  assert.deepEqual(await v.evaluate('keysPassedOn'), ['Control']);
});
