/* Browsers split large WebSocket messages into fragments. Every message must
   arrive whole, whatever its size and however its bytes are chunked. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const test = require('node:test');

const h = require('./helpers');

const FRAGMENT = 120000; // what Chrome uses

/** Split one message the way a browser does: text frame, then continuations. */
function fragments(text, size = FRAGMENT) {
  const data = Buffer.from(text, 'utf8');
  const out = [];
  for (let at = 0; at < data.length; at += size) {
    out.push(h.clientFrame(data.subarray(at, at + size), { opcode: at === 0 ? 0x1 : 0x0, fin: at + size >= data.length }));
  }
  return out;
}

const saveMessage = (doc, strokes) => JSON.stringify({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: strokes }, exportPdf: false });

test('a fragmented save larger than 200 KB is written to disk', async (t) => {
  const doc = h.tempDoc(t);
  const { port } = await h.startServer(t);
  const c = await h.connect(t, port);
  const strokes = h.strokesOfSize(210 * 1024);
  const parts = fragments(saveMessage(doc, strokes));
  assert.ok(parts.length >= 2);
  for (const p of parts) c.sendRaw(p);
  await c.waitFor('saved_ink');
  assert.strictEqual(h.strokesOn(doc.xopp, 1).length, strokes.length);
});

test('a fragmented draft is saved when the viewer closes', async (t) => {
  const doc = h.tempDoc(t);
  let flushed;
  const closed = new Promise((r) => { flushed = r; });
  const { port } = await h.startServer(t, { onUnsavedClose: (pdfPath, strokesByPage) => flushed({ pdfPath, strokesByPage }) });
  const c = await h.connect(t, port);
  const strokes = h.strokesOfSize(210 * 1024);
  const draft = JSON.stringify({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: strokes } });
  c.sendRaw(Buffer.concat([...fragments(draft), h.clientFrame(Buffer.from([0x03, 0xe9]), { opcode: 0x8 })]));

  const got = await Promise.race([closed, h.sleep(5000).then(() => null)]);
  assert.ok(got, 'the draft was not flushed on close');
  assert.strictEqual(got.pdfPath.toLowerCase(), doc.pdf.toLowerCase());
  assert.strictEqual(got.strokesByPage[1].length, strokes.length);
});

test('a ping between two fragments is answered and the message still arrives', async (t) => {
  const doc = h.tempDoc(t);
  const { port } = await h.startServer(t);
  const c = await h.connect(t, port);
  const [first, ...rest] = fragments(saveMessage(doc, [h.readerStroke('a', 100)]), 60);
  c.sendRaw(first);
  c.sendRaw(h.clientFrame('still there?', { opcode: 0x9 }));
  const pong = await c.waitForControl(0xa);
  assert.strictEqual(pong.payload.toString(), 'still there?');
  for (const p of rest) c.sendRaw(p);
  await c.waitFor('saved_ink');
  assert.strictEqual(h.strokesOn(doc.xopp, 1).length, 1);
});

test('characters split across fragments and single-byte chunks are reassembled', async (t) => {
  const files = [];
  const { port } = await h.startServer(t, { onSyncTexGoto: async (file) => { files.push(file); return true; } });
  const c = await h.connect(t, port);
  const name = 'סיכום é 𝛼.tex';
  const bytes = Buffer.concat(fragments(JSON.stringify({ type: 'synctex_goto', file: name, line: 1 }), 5));
  for (const b of bytes) {
    c.sendRaw(Buffer.from([b]));
    await new Promise((r) => setImmediate(r));
  }
  await c.waitFor('synctex_ok');
  assert.deepStrictEqual(files, [name]);
});

test('protocol errors close the connection with 1002', async (t) => {
  const { port } = await h.startServer(t);
  const cases = {
    'continuation without a start': [h.clientFrame('x', { opcode: 0x0 })],
    'new message inside a fragmented one': [h.clientFrame('{', { fin: false }), h.clientFrame('{}')],
    'fragmented ping': [h.clientFrame('x', { opcode: 0x9, fin: false })],
    'oversized ping': [h.clientFrame(Buffer.alloc(126), { opcode: 0x9 })],
    'unmasked frame': [h.clientFrame('{}', { masked: false })],
  };
  for (const [name, frames] of Object.entries(cases)) {
    const c = await h.connect(t, port);
    c.sendRaw(Buffer.concat(frames));
    assert.strictEqual((await c.waitForControl(0x8)).code, 1002, name);
    await c.waitForClose();
  }
});

test('messages over the size cap are refused before they are buffered', async (t) => {
  const { MAX_WS_MESSAGE_BYTES } = require('../ink-server');
  // The largest dropped PDF (40 MB) arrives as base64 text and must still fit.
  assert.ok(MAX_WS_MESSAGE_BYTES > (40 * 1024 * 1024 * 4) / 3 + 1024);

  const { port } = await h.startServer(t);
  const c = await h.connect(t, port);
  const header = h.clientFrame(Buffer.alloc(0)).subarray(0, 1);
  const len = Buffer.alloc(9);
  len[0] = 0xff;
  len.writeBigUInt64BE(BigInt(MAX_WS_MESSAGE_BYTES + 1), 1);
  c.sendRaw(Buffer.concat([header, len]));
  assert.match((await c.waitFor('error')).message, /too large/i);
  assert.strictEqual((await c.waitForControl(0x8)).code, 1009);
  await c.waitForClose();
});

test('the size cap counts all fragments of a message together', () => {
  const { createWsFrameReader } = require('../ink-server');
  const seen = [];
  const reader = createWsFrameReader({
    maxMessageBytes: 100,
    onText: (s) => seen.push(s),
    onPing: () => {},
    onClose: () => {},
    onError: (code) => seen.push(code),
  });
  reader(h.clientFrame('a'.repeat(60), { fin: false }));
  reader(h.clientFrame('b'.repeat(40), { opcode: 0x0 }));
  reader(h.clientFrame('a'.repeat(60), { fin: false }));
  reader(h.clientFrame('b'.repeat(41), { opcode: 0x0 }));
  reader(h.clientFrame('ignored after the error'));
  assert.deepStrictEqual(seen, ['a'.repeat(60) + 'b'.repeat(40), 1009]);
});

test('a client that disconnects mid-message leaves the file alone', async (t) => {
  const doc = h.tempDoc(t);
  const { port } = await h.startServer(t);
  const c = await h.connect(t, port);
  c.sendRaw(fragments(saveMessage(doc, h.strokesOfSize(210 * 1024)))[0]);
  await h.sleep(50);
  c.socket.destroy();
  await h.sleep(100);
  assert.strictEqual(fs.existsSync(doc.xopp), false);
});
