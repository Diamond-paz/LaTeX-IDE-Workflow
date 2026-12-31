/* The reader's _annotated.pdf must never drop content it cannot draw. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const test = require('node:test');
const { PDFDocument } = require('pdf-lib');

const h = require('./helpers');
const { saveInkFiles } = require('../ink-server');

const MARK = Buffer.from('%PDF-1.7 exported by Zournal++');
const S = h.readerStroke('a', 100);
const plain = '<layer>\n<stroke tool="pen" color="#000000ff" width="1.41 0.7" capStyle="round">10 10 50 50 90 10</stroke>\n</layer>';
const text = '<text font="Sans" size="12" x="100" y="200" color="#000000ff">note</text>';

async function exportAfterSave(t, pagesXml) {
  const doc = h.tempDoc(t);
  if (pagesXml) fs.writeFileSync(doc.xopp, h.gzipXopp(pagesXml));
  fs.writeFileSync(doc.annotated, MARK);
  const res = await saveInkFiles(doc.pdf, { 1: [S] }, true);
  assert.strictEqual(h.strokesOn(doc.xopp, 1, 'pdf-reader').length, 1, 'the ink itself is always saved');
  return { res, kept: fs.readFileSync(doc.annotated).equals(MARK), doc };
}

const cannotDraw = {
  text: h.pageXml(1, `<layer>\n${text}\n</layer>`),
  'text in the reader layer': h.pageXml(1, `<layer/>\n<layer name="PDF Reader">\n${text}\n</layer>`),
  image: h.pageXml(1, '<layer>\n<image left="1" top="1" right="9" bottom="9">iVBORw0KGgo=</image>\n</layer>'),
  'dashed stroke': h.pageXml(1, '<layer>\n<stroke tool="pen" color="#000000ff" width="1.41" capStyle="round" style="dash">10 10 50 50</stroke>\n</layer>'),
  'filled stroke': h.pageXml(1, '<layer>\n<stroke tool="pen" color="#000000ff" width="1.41" fill="80" capStyle="round">10 10 50 50</stroke>\n</layer>'),
  whiteout: h.pageXml(1, '<layer>\n<stroke tool="eraser" color="#ffffffff" width="8" capStyle="round">10 10 50 50</stroke>\n</layer>'),
  'inserted page': h.pageXml(1, '<layer/>') + h.solidPageXml('<layer/>'),
  'duplicated page': h.pageXml(1, '<layer/>') + h.pageXml(1, '<layer/>', { first: false }),
  'ink on a page the PDF lost': h.pageXml(1, '<layer/>') + h.pageXml(99, plain),
};

for (const [name, xml] of Object.entries(cannotDraw)) {
  test(`the export made by Zournal++ is left alone: ${name}`, async (t) => {
    const { res, kept } = await exportAfterSave(t, xml);
    assert.strictEqual(kept, true);
    assert.strictEqual(res.exportSkipped, true);
    assert.match(res.exportedFile, /doc\.xopp.*Zournal\+\+/);
  });
}

const canDraw = {
  'no file yet': null,
  'plain and pressure strokes': h.pageXml(1, plain),
  'blank page the PDF lost': h.pageXml(1, '<layer/>') + h.pageXml(99, '<layer/>'),
};

for (const [name, xml] of Object.entries(canDraw)) {
  test(`the reader still exports: ${name}`, async (t) => {
    const { res, kept, doc } = await exportAfterSave(t, xml);
    assert.strictEqual(kept, false);
    assert.strictEqual(res.exportSkipped, false);
    assert.strictEqual(res.exportedFile, 'doc_annotated.pdf');
    const [out, src] = await Promise.all([doc.annotated, doc.pdf].map((f) => PDFDocument.load(fs.readFileSync(f))));
    assert.strictEqual(out.getPageCount(), src.getPageCount());
  });
}
