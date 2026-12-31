/* Duplicated pages, and PDFs that lose pages after a recompile. */
'use strict';

const assert = require('node:assert');
const test = require('node:test');

const h = require('./helpers');

const stroke = (y) => `<stroke tool="pen" ts="0ll" fn="" color="#1971c2ff" width="1.31" capStyle="round">60 ${y} 200 ${y}</stroke>`;
const reader = (...ys) => `<layer/>\n<layer name="PDF Reader">\n${ys.map(stroke).join('\n')}\n</layer>`;
const load = (buf, n) => h.codec.parseXoppBufferToStrokes(buf, { pdfPageCount: n });
const save = (buf, strokes, n) => h.codec.mergePdfReaderStrokesIntoXopp(buf, 'doc.pdf', h.dims(n), strokes);
const pages = (buf) => h.xmlOf(buf).match(/<page[\s\S]*?<\/page>/g);

test('a duplicated page does not multiply ink over load and save cycles', () => {
  let buf = h.gzipXopp(h.pageXml(1, reader(60)) + h.pageXml(1, reader(60, 90), { first: false }));
  const before = pages(buf);
  for (let i = 0; i < 6; i++) {
    const { strokesByPage } = load(buf, 1);
    assert.strictEqual(strokesByPage[1].length, 1, `cycle ${i + 1}`);
    buf = save(buf, strokesByPage, 1).buffer;
  }
  assert.deepStrictEqual(pages(buf), before);
});

test('new ink goes to the first page of a duplicated pair', () => {
  const buf = h.gzipXopp(h.pageXml(1, '<layer/>') + h.pageXml(1, reader(90), { first: false }));
  const after = pages(save(buf, { 1: [h.readerStroke('a', 100)] }, 1).buffer);
  assert.strictEqual(after.length, 2);
  assert.match(after[0], /PDF Reader/);
  assert.strictEqual(after[1], pages(buf)[1]);
});

test('a duplicated page counts as an inserted page', () => {
  const buf = h.gzipXopp(h.pageXml(1, '<layer/>') + h.pageXml(1, '<layer/>', { first: false }));
  assert.strictEqual(load(buf, 1).hasNonPdfPages, true);
  assert.strictEqual(save(buf, {}, 1).hasAnyContent, true);
});

test('ink on pages the PDF no longer has is kept', () => {
  const buf = h.gzipXopp([1, 2, 3].map((n) => h.pageXml(n, reader(60))).join(''));
  const { strokesByPage } = load(buf, 2);
  assert.deepStrictEqual(Object.keys(strokesByPage), ['1', '2']);

  const withNew = save(buf, { ...strokesByPage, 2: [...strokesByPage[2], h.readerStroke('new', 300)] }, 2);
  assert.strictEqual(pages(withNew.buffer)[2], pages(buf)[2]);

  const allErased = save(buf, {}, 2);
  assert.strictEqual(pages(allErased.buffer)[2], pages(buf)[2]);
  assert.strictEqual(allErased.hasAnyContent, true, 'the file must not be deleted');
  assert.strictEqual(load(allErased.buffer, 3).strokesByPage[3].length, 1); // back once the page returns
});

test('a viewer that still shows a removed page can save ink on it', () => {
  const buf = h.gzipXopp([1, 2].map((n) => h.pageXml(n, reader(60))).join(''));
  const { strokesByPage } = load(buf, 2);
  const after = save(buf, { ...strokesByPage, 2: [...strokesByPage[2], h.readerStroke('late', 300)] }, 1);
  assert.strictEqual(load(after.buffer, 2).strokesByPage[2].length, 2);
});

test('blank leftover pages do not keep a file without ink alive', () => {
  const buf = h.gzipXopp([1, 2].map((n) => h.pageXml(n, '<layer/>')).join(''));
  assert.strictEqual(save(buf, {}, 1).hasAnyContent, false);
});

test('identical copies left by earlier versions collapse into one stroke', () => {
  const layer = (n) => `<layer name="PDF Reader">\n${Array(n).fill(stroke(60)).join('\n')}\n</layer>`;
  const buf = h.gzipXopp(h.pageXml(1, `<layer/>\n${layer(4)}\n${layer(2)}`));
  const { strokesByPage } = load(buf, 1);
  assert.strictEqual(strokesByPage[1].length, 1);
  const healed = h.xmlOf(save(buf, strokesByPage, 1).buffer);
  assert.strictEqual(healed.match(/<stroke/g).length, 1);
  assert.strictEqual(healed.match(/PDF Reader/g).length, 1);
});
