/* Zournal++ writes an empty layer as <layer/>. It must not swallow the next one. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const test = require('node:test');

const h = require('./helpers');

const readerLayers = (buf) => (h.xmlOf(buf).match(/<layer name="PDF Reader">/g) || []).length;
const onPage1 = (buf) => h.codec.parseXoppBufferToStrokes(buf).strokesByPage[1] || [];

function saveAndErase(start, pdfPath, pageDims) {
  const mine = { 1: [h.readerStroke('a', 100)] };
  let buf = start;
  for (let i = 0; i < 3; i++) {
    buf = h.codec.mergePdfReaderStrokesIntoXopp(buf, pdfPath, pageDims, mine).buffer;
    assert.deepStrictEqual(onPage1(buf).map((s) => s.origin), ['pdf-reader'], `save ${i + 1}`);
    assert.strictEqual(readerLayers(buf), 1);
  }
  buf = h.codec.mergePdfReaderStrokesIntoXopp(buf, pdfPath, pageDims, {}).buffer;
  assert.strictEqual(onPage1(buf).length, 0, 'the erased stroke is still in the file');
}

for (const empty of ['<layer/>', '<layer />', '<layer name="Notes"/>', '<layer name="a > b"/>', '<layer></layer>']) {
  test(`one reader stroke stays one stroke next to ${empty}`, () => {
    saveAndErase(h.gzipXopp(h.pageXml(1, empty)), 'doc.pdf', h.dims(1));
  });
}

test('a layer name containing ">" does not hide its strokes', () => {
  const buf = h.gzipXopp(h.pageXml(1, '<layer name="a > b">\n<stroke tool="pen" color="#ff0000ff" width="1.41" capStyle="round">10 10 50 50</stroke>\n</layer>'));
  assert.deepStrictEqual(onPage1(buf).map((s) => s.origin), ['zournal']);
});

const exe = h.findZournalExe();
test('the same holds for a file written by Zournal++ itself', { skip: exe ? false : 'Zournal++ build not found' }, (t) => {
  const doc = h.tempDoc(t);
  h.runZournal(exe, ['-s', doc.xopp, doc.pdf], doc.dir);
  const buf = fs.readFileSync(doc.xopp);
  assert.match(h.xmlOf(buf), /<layer\/>/);
  saveAndErase(buf, doc.pdf, h.codec.parseXoppBufferToStrokes(buf).pageDims);
});
