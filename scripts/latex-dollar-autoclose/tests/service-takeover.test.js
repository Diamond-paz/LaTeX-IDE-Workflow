/* One editor window runs the ink service for the viewers of all windows. When it
   is closed, another window takes over, and the viewers find it by themselves. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const test = require('node:test');
const { startInkServer } = require('../ink-server');
const { connect, gzipXopp, pageXml, sleep, startServer, strokesOn, tempDoc } = require('./helpers');
const { openViewer } = require('./viewer-browser');

const listens = async (server, ms = 6000) => {
  for (const end = Date.now() + ms; !server.listening && Date.now() < end;) await sleep(20);
  return server.listening;
};

const waitingServer = (t, port) => {
  const bridge = startInkServer(port);
  t.after(() => bridge.dispose());
  return bridge;
};

test('a second window takes over when the first one is closed', async (t) => {
  const doc = tempDoc(t);
  fs.writeFileSync(doc.xopp, gzipXopp(pageXml(1, '<layer>\n<stroke tool="pen" color="#ff0000ff" width="2">100 200 400 200</stroke>\n</layer>')));
  const { bridge: first, port } = await startServer(t);
  const second = waitingServer(t, port);
  await sleep(400);
  assert.equal(second.server.listening, false);

  const load = async () => {
    const c = await connect(t, port);
    c.send({ type: 'load_ink', pdfUri: doc.uri });
    return Object.keys((await c.waitFor('loaded_ink')).strokesByPage);
  };
  assert.deepEqual(await load(), ['1'], 'the first one answers');
  first.dispose();
  assert.equal(await listens(second.server), true);
  assert.deepEqual(await load(), ['1'], 'the second one answers');
});

test('of several waiting windows one takes over, and then the next', async (t) => {
  const { bridge: first, port } = await startServer(t);
  const others = [waitingServer(t, port), waitingServer(t, port), waitingServer(t, port)];
  let owner = first;
  while (others.length) {
    await sleep(300);
    assert.equal(others.filter((o) => o.server.listening).length, 0);
    owner.dispose();
    for (const end = Date.now() + 6000; !others.some((o) => o.server.listening) && Date.now() < end;) await sleep(20);
    const next = others.findIndex((o) => o.server.listening);
    assert.notEqual(next, -1, `${others.length} waiting`);
    [owner] = others.splice(next, 1);
  }
});

test('a window that is closed while it waits does nothing afterwards', async (t) => {
  const { bridge: first, port } = await startServer(t);
  const second = waitingServer(t, port);
  await sleep(300);
  second.dispose();
  first.dispose();
  await sleep(1200);
  assert.equal(second.server.listening, false);
});

test('another program that has the port is not asked again and again', async (t) => {
  let asked = 0;
  const other = net.createServer((socket) => {
    asked++;
    socket.on('error', () => {});
    socket.destroy();
  });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  t.after(() => other.close());
  const waiting = waitingServer(t, other.address().port);
  await sleep(2500);
  assert.ok(asked >= 2 && asked <= 5, `${asked} connections in 2.5 s`);
  await new Promise((r) => other.close(r));
  assert.equal(await listens(waiting.server), true, 'and the port is used once it is free');
});

test('a viewer saves what was drawn without a service, and gets new ink again', async (t) => {
  const doc = tempDoc(t);
  const { bridge: first, port } = await startServer(t);
  const v = await openViewer(t, { ink: { port, uri: doc.uri } });
  if (!v) return;
  const draw = async (y) => {
    await v.down(250, y);
    await v.move(450, y, { buttons: 1 });
    await v.up(450, y);
  };
  const until = async (condition, what) => {
    for (let i = 0; i < 160; i++) {
      if (await condition()) return;
      await v.sleep(50);
    }
    assert.fail(what);
  };
  const saved = (n) => () => fs.existsSync(doc.xopp) && strokesOn(doc.xopp, 1, 'pdf-reader').length === n;
  const unsaved = () => v.evaluate('__doqInkApi.getActiveState().hasUnsavedChanges');

  await v.evaluate("__doqInkApi.setTool('pen')");
  await draw(300);
  await until(saved(1), 'the first service saves');
  await until(async () => !(await unsaved()), 'and says so');

  first.dispose();
  await sleep(300);
  await draw(400);
  await sleep(1200); // Longer than the reader waits before it saves
  assert.equal(await unsaved(), true, 'nobody could save it');
  assert.equal(saved(1)(), true);

  waitingServer(t, port);
  await until(saved(2), 'the next service gets it without another stroke');
  await until(async () => !(await unsaved()), 'the viewer knows');

  // Now ink that Zournal++ adds has to arrive, although nothing is drawn here any more
  const pixels = `(() => { const c = document.querySelector('.page canvas.doq-ink-pen-canvas'); const d = c.getContext('2d').getImageData(0, c.height * 0.89, c.width, 8).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 128; return n; })()`;
  assert.equal(await v.evaluate(pixels), 0);
  const xml = require('node:zlib').gunzipSync(fs.readFileSync(doc.xopp)).toString('utf8');
  fs.writeFileSync(doc.xopp, require('node:zlib').gzipSync(xml.replace('<layer', '<layer>\n<stroke tool="pen" color="#ff0000ff" width="6">100 753 400 753</stroke>\n</layer>\n<layer')));
  await until(async () => (await v.evaluate(pixels)) > 0, 'ink from Zournal++ is shown');
  assert.deepEqual(v.errors.filter((e) => !/WebSocket/.test(e)), []);
});

test('a viewer that starts before the service loads the ink a moment later', async (t) => {
  const doc = tempDoc(t);
  fs.writeFileSync(doc.xopp, gzipXopp(pageXml(1, '<layer>\n<stroke tool="pen" color="#ff0000ff" width="6">100 200 400 200</stroke>\n</layer>')));
  const { bridge, port } = await startServer(t);
  bridge.dispose();
  await sleep(100);
  const v = await openViewer(t, { ink: { port, uri: doc.uri } });
  if (!v) return;
  const canvases = () => v.evaluate("document.querySelectorAll('canvas.doq-ink-canvas').length");
  assert.equal(await canvases(), 0);
  waitingServer(t, port);
  for (let i = 0; i < 160 && !(await canvases()); i++) await v.sleep(50);
  assert.equal(await canvases(), 1);
});
