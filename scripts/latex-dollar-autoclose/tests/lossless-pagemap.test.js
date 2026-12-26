/* Zournal++ content must survive a reader save byte for byte, and strokes must
   map strictly by the PDF page number stored in each page background. */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const h = require('./helpers');

const SOLID_BEFORE = h.solidPageXml('<layer>\n<stroke tool="pen" ts="1234ll" fn="" color="#ff0000ff" width="1.80 1.10 1.95" capStyle="round">50.00 50.00 100.00 80.00 150.00 60.00</stroke>\n</layer>');
const SOLID_BETWEEN = h.solidPageXml('<layer>\n<stroke tool="pen" ts="9999ll" fn="" color="#008000ff" width="2.10" capStyle="butt">80.00 80.00 200.00 200.00</stroke>\n</layer>');
const STROKE_1 = '<stroke tool="pen" ts="5678ll" fn="voice.ogg" color="#000000ff" width="1.41 0.85 1.92 1.10" capStyle="round">72.00 100.00 140.00 120.00 220.00 110.00 300.00 150.00</stroke>';
const TEXT_1 = '<text font="Sans" size="12" x="100.00" y="200.00" color="#3333ccff">Hello Hilbert Space</text>';
const TEX_1 = '<teximage text="x^2 + y^2 = r^2" left="120.00" top="260.00" right="240.00" bottom="300.00">iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==</teximage>';
const STROKE_2 = '<stroke tool="pen" ts="7777ll" fn="" color="#1971c2ff" width="1.60 0.70 2.40" capStyle="square">90.00 110.00 190.00 160.00 250.00 120.00</stroke>';

const fixture = () => h.gzipXopp(
  SOLID_BEFORE
  + h.pageXml(1, `<layer>\n${STROKE_1}\n${TEXT_1}\n${TEX_1}\n</layer>`)
  + SOLID_BETWEEN
  + h.pageXml(2, `<layer>\n${STROKE_2}\n</layer>`),
);
const highlight = h.readerStroke('pr_1', 350, { tool: 'highlighter', color: '#ffd43b', width: 24, opacity: 0.36 });

test('strokes map by pageno, inserted pages stay hidden, pressure widths survive', () => {
  const r = h.codec.parseXoppBufferToStrokes(fixture(), { pdfPageCount: 2 });
  assert.deepStrictEqual(Object.keys(r.strokesByPage).map(Number).sort(), [1, 2]);
  assert.deepStrictEqual(r.strokesByPage[1].map((s) => s.origin), ['zournal']);
  assert.deepStrictEqual(r.strokesByPage[2].map((s) => s.origin), ['zournal']);
  assert.strictEqual(r.strokesByPage[1][0].widths.length, 3);
  assert.strictEqual(r.hasNonPdfPages, true);
  assert.strictEqual(r.hasZournalContent, true);
});

test('pages past the end of the PDF are hidden from the viewer', () => {
  const r = h.codec.parseXoppBufferToStrokes(fixture(), { pdfPageCount: 1 });
  assert.deepStrictEqual(Object.keys(r.strokesByPage).map(Number), [1]);
});

test('a reader stroke is added without touching any Zournal++ node', () => {
  const merged = h.codec.mergePdfReaderStrokesIntoXopp(fixture(), 'doc.pdf', h.dims(2), { 1: [highlight] });
  const xml = h.xmlOf(merged.buffer);
  const kept = [SOLID_BEFORE, SOLID_BETWEEN, STROKE_1, TEXT_1, TEX_1, STROKE_2];
  for (const node of kept) assert.ok(xml.includes(node.trimEnd()), `lost: ${node.slice(0, 60)}`);
  assert.ok(xml.includes('<layer name="PDF Reader">'));

  const order = [SOLID_BEFORE.trimEnd(), 'pageno="1"', SOLID_BETWEEN.trimEnd(), 'pageno="2"'].map((s) => xml.indexOf(s));
  assert.deepStrictEqual(order, [...order].sort((a, b) => a - b));

  const r = h.codec.parseXoppBufferToStrokes(merged.buffer, { pdfPageCount: 2 });
  assert.deepStrictEqual(r.strokesByPage[1].map((s) => s.origin).sort(), ['pdf-reader', 'zournal']);
  assert.strictEqual(r.strokesByPage[2].length, 1);
});

const exe = h.findZournalExe();
test('Zournal++ opens and exports a merged file', { skip: exe ? false : 'Zournal++ build not found' }, (t) => {
  const doc = h.tempDoc(t, 'Exam(English)-Classic.pdf');
  const merged = h.codec.mergePdfReaderStrokesIntoXopp(fixture(), doc.pdf, h.dims(2), { 1: [highlight] });
  fs.writeFileSync(doc.xopp, merged.buffer);
  const out = path.join(doc.dir, 'exported.pdf');
  h.runZournal(exe, ['-p', out, doc.xopp], doc.dir);
  assert.strictEqual(fs.readFileSync(out).subarray(0, 5).toString('ascii'), '%PDF-');
});
