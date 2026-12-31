/* Live sync between Zournal++ and an open viewer, and viewer refreshes. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const test = require('node:test');

const h = require('./helpers');

const count = (msg, page, origin) => (msg.strokesByPage[page] || []).filter((s) => !origin || s.origin === origin).length;

test('Zournal++ writes reach the viewer, and refreshes keep unsaved ink', async (t) => {
  const doc = h.tempDoc(t);
  const { port } = await h.startServer(t);
  const c = await h.connect(t, port);

  c.send({ type: 'load_ink', pdfUri: doc.uri });
  assert.deepStrictEqual((await c.waitFor('loaded_ink')).strokesByPage, {});

  await t.test('five quick writes end with all five strokes shown', async () => {
    c.clear();
    for (let n = 1; n <= 5; n++) {
      const strokes = Array.from({ length: n }, (_, i) => `<stroke tool="pen" color="#000000ff" width="1.41">${70 + i * 20} 100 ${140 + i * 20} 140</stroke>`);
      const tmp = `${doc.xopp}.ext.tmp`;
      fs.writeFileSync(tmp, h.gzipXopp(h.pageXml(1, `<layer>\n${strokes.join('\n')}\n</layer>`)));
      fs.renameSync(tmp, doc.xopp);
      await h.sleep(40);
    }
    await c.waitUntil('five strokes', (m) => m.type === 'external_ink_updated' && count(m, 1) === 5);
  });

  await t.test('an old .ink.json is ignored when the .xopp exists', async () => {
    fs.writeFileSync(doc.pdf.replace(/\.pdf$/, '.ink.json'), JSON.stringify({ strokesByPage: { 1: [h.readerStroke('legacy', 10)] } }));
    c.clear();
    c.send({ type: 'load_ink', pdfUri: doc.uri, forceDisk: true });
    assert.strictEqual(count(await c.waitFor('loaded_ink'), 1, 'zournal'), 5);
  });

  await t.test('a refresh before the autosave keeps the new stroke', async () => {
    const onDisk = h.strokesOn(doc.xopp, 1);
    c.send({ type: 'sync_draft', pdfUri: doc.uri, dirty: true, strokesByPage: { 1: [...onDisk, h.readerStroke('mine', 300)] } });
    c.clear();
    c.send({ type: 'load_ink', pdfUri: doc.uri });
    const loaded = await c.waitFor('loaded_ink');
    assert.strictEqual(count(loaded, 1, 'zournal'), 5);
    assert.strictEqual(count(loaded, 1, 'pdf-reader'), 1);

    c.clear();
    c.send({ type: 'save_ink', pdfUri: doc.uri, strokesByPage: loaded.strokesByPage, exportPdf: true });
    c.send({ type: 'load_ink', pdfUri: doc.uri });
    assert.strictEqual(count(await c.waitFor('saved_ink'), 1), 6);
    assert.strictEqual(count(await c.waitFor('loaded_ink'), 1), 6);
  });
});
