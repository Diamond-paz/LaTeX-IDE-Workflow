/* Loads, drafts and saves that overlap or fail must never cost ink. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const test = require('node:test');

const h = require('./helpers');

const ys = (strokes) => (strokes || []).map((s) => Math.round(s.points[0][1])).sort((a, b) => a - b);
const onDisk = (doc) => ys(h.strokesOn(doc.xopp, 1));
const S = (y) => h.readerStroke(`s${y}`, y);

const writeInk = (doc, ...at) => fs.writeFileSync(
  doc.xopp,
  h.codec.mergePdfReaderStrokesIntoXopp(null, doc.pdf, h.dims(1), { 1: at.map(S) }).buffer,
);

/** Make reads of one file fail, as a virus scanner or sync client can. */
function blockReads(t, file) {
  const real = fs.promises.readFile;
  const mock = t.mock.method(fs.promises, 'readFile', (f, ...rest) => (
    String(f).toLowerCase() === file.toLowerCase()
      ? Promise.reject(Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }))
      : real(f, ...rest)));
  return () => mock.mock.restore();
}

/** Hold the first save at its final step until released. */
function holdRename(t, file) {
  const real = fs.promises.rename;
  let release;
  let reached;
  const gate = new Promise((r) => { release = r; });
  const started = new Promise((r) => { reached = r; });
  let used = false;
  t.mock.method(fs.promises, 'rename', async (from, to) => {
    if (!used && String(to).toLowerCase() === file.toLowerCase()) {
      used = true;
      reached();
      await gate;
    }
    return real(from, to);
  });
  return { started, release };
}

async function open(t, doc, hooks) {
  const { port } = await h.startServer(t, hooks);
  const c = await h.connect(t, port);
  const load = async (extra = {}) => {
    c.clear();
    c.send({ type: 'load_ink', pdfUri: doc.uri, ...extra });
    return c.waitUntil('load reply', (m) => m.type === 'loaded_ink' || m.type === 'error');
  };
  const save = async (strokes, baseRev, extra = {}) => {
    c.clear();
    c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: strokes }, baseRev, exportPdf: false, ...extra });
    return c.waitFor('saved_ink');
  };
  return { c, port, load, save };
}

test('an unreadable file is reported, and drawing afterwards keeps its ink', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100, 150, 200);
  const { load, save } = await open(t, doc);
  const unblock = blockReads(t, doc.xopp);
  const failed = await load();
  unblock();
  assert.strictEqual(failed.type, 'error');
  assert.match(failed.message, /could not read/i);

  const saved = await save([S(300)], null); // the viewer has no base revision yet
  assert.deepStrictEqual(onDisk(doc), [100, 150, 200, 300]);
  assert.strictEqual(saved.refresh, true);
  assert.deepStrictEqual(ys(saved.strokesByPage[1]), [100, 150, 200, 300]);
  assert.strictEqual(saved.addedReaderIds.length, 3);
});

test('a save never overwrites a file it cannot read', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100);
  const before = fs.readFileSync(doc.xopp);
  const { c, load } = await open(t, doc);
  const { revHash } = await load();
  blockReads(t, doc.xopp);
  c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: [S(300)] }, baseRev: revHash, exportPdf: false });
  await c.waitFor('error');
  assert.ok(fs.readFileSync(doc.xopp).equals(before));
});

test('a stroke drawn while a save runs stays in the draft', async (t) => {
  const doc = h.tempDoc(t);
  const { c, load } = await open(t, doc);
  const { revHash } = await load();
  const hold = holdRename(t, doc.xopp);
  c.clear();
  c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: [S(100)] }, baseRev: revHash, exportPdf: false });
  await hold.started;
  c.send({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: [S(100), S(200)] }, baseRev: revHash });
  await h.sleep(30);
  hold.release();
  await c.waitFor('saved_ink');

  const loaded = await load();
  assert.strictEqual(loaded.isDirtyDraft, true);
  assert.deepStrictEqual(ys(loaded.strokesByPage[1]), [100, 200]);
});

test('a stroke erased while a save runs stays erased', async (t) => {
  const doc = h.tempDoc(t);
  const { c, load } = await open(t, doc);
  const { revHash } = await load();
  const hold = holdRename(t, doc.xopp);
  const send = (strokes, editSeq) => c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: strokes }, baseRev: revHash, editSeq, exportPdf: false });
  send([S(100), S(200)], 1);
  await hold.started;
  send([S(100)], 2); // the viewer has not seen the first reply yet
  await h.sleep(30);
  hold.release();
  await c.waitUntil('second save', (m) => m.type === 'saved_ink' && m.editSeq === 2);
  assert.deepStrictEqual(onDisk(doc), [100]);
});

test('a failed save leaves its strokes in the draft', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100);
  const { c, load } = await open(t, doc);
  const first = await load();
  const unblock = blockReads(t, doc.xopp);
  c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: [...first.strokesByPage[1], S(200)] }, baseRev: first.revHash, exportPdf: false });
  await c.waitFor('error');
  unblock();
  const again = await load();
  assert.strictEqual(again.isDirtyDraft, true);
  assert.deepStrictEqual(ys(again.strokesByPage[1]), [100, 200]);
});

test('ink saved by one viewer survives a save from another', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100);
  const a = await open(t, doc);
  const b = await h.connect(t, a.port);
  const first = await a.load();
  b.send({ type: 'load_ink', pdfUri: doc.uri });
  await b.waitFor('loaded_ink');

  await a.save([...first.strokesByPage[1], S(200)], first.revHash);
  // The second viewer is told about it even though this server wrote the file.
  const update = await b.waitFor('external_ink_updated');
  assert.deepStrictEqual(ys(update.strokesByPage[1]), [100, 200]);

  // Even a viewer that had not processed that update must not undo it.
  b.clear();
  b.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: { 1: [...first.strokesByPage[1], S(300)] }, baseRev: first.revHash, exportPdf: false });
  const saved = await b.waitFor('saved_ink');
  assert.deepStrictEqual(onDisk(doc), [100, 200, 300]);
  assert.strictEqual(saved.refresh, true);
});

test('erasing, undoing and erasing again all reach the file', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100, 200);
  const { load, save } = await open(t, doc);
  const first = await load();
  const all = first.strokesByPage[1];
  const s1 = await save([all[0]], first.revHash);
  assert.deepStrictEqual(onDisk(doc), [100]);
  assert.strictEqual(s1.refresh, false);
  const s2 = await save(all, s1.revHash);
  assert.deepStrictEqual(onDisk(doc), [100, 200]);
  const s3 = await save([...all, S(300)], s2.revHash);
  await save([S(300)], s3.revHash);
  assert.deepStrictEqual(onDisk(doc), [300]);
});

test('a viewer opened before the file existed keeps what Zournal++ created', async (t) => {
  const doc = h.tempDoc(t);
  const { load, save } = await open(t, doc);
  const { revHash } = await load();
  writeInk(doc, 100);
  await save([S(200)], revHash);
  assert.deepStrictEqual(onDisk(doc), [100, 200]);
});

test('a draft flushed on close is merged with newer ink in the file', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100);
  const { saveInkFiles } = require('../ink-server');
  let done;
  const flushed = new Promise((r) => { done = r; });
  const { c, load } = await open(t, doc, {
    onUnsavedClose: async (pdf, strokes, viewer) => { await saveInkFiles(pdf, strokes, false, viewer); done(); },
  });
  const first = await load();
  c.send({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: [...first.strokesByPage[1], S(300)] }, baseRev: first.revHash });
  await h.sleep(30);
  c.socket.destroy();
  writeInk(doc, 100, 200);
  await flushed;
  assert.deepStrictEqual(onDisk(doc), [100, 200, 300]);
});

test('if the flush on close fails, reopening the PDF brings the ink back', async (t) => {
  const doc = h.tempDoc(t);
  let failed;
  const attempt = new Promise((r) => { failed = r; });
  const { c, port, load } = await open(t, doc, { onUnsavedClose: async () => { failed(); throw new Error('disk full'); } });
  const { revHash } = await load();
  c.send({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: [S(100)] }, baseRev: revHash });
  await h.sleep(30);
  c.socket.destroy();
  await attempt;
  await h.sleep(20);
  const again = await h.connect(t, port);
  again.send({ type: 'load_ink', pdfUri: doc.uri });
  const loaded = await again.waitFor('loaded_ink');
  assert.strictEqual(loaded.isDirtyDraft, true);
  assert.deepStrictEqual(ys(loaded.strokesByPage[1]), [100]);
});

test('reloading with F5 keeps ink that is not saved yet', async (t) => {
  const doc = h.tempDoc(t);
  writeInk(doc, 100);
  const { c, load } = await open(t, doc);
  const first = await load();
  c.send({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: [...first.strokesByPage[1], S(200)] }, baseRev: first.revHash });
  assert.deepStrictEqual(ys((await load({ forceDisk: true })).strokesByPage[1]), [100, 200]);
});

test('the reply names the edit it covers', async (t) => {
  const doc = h.tempDoc(t);
  const { load, save } = await open(t, doc);
  const { revHash } = await load();
  assert.strictEqual((await save([S(100)], revHash, { editSeq: 7 })).editSeq, 7);
});
