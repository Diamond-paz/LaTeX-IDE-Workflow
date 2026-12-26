/* The reader owns only the plain strokes in its own layer. Anything else there
   was made in Zournal++ and must survive reader saves byte for byte. */
'use strict';

const assert = require('node:assert');
const test = require('node:test');

const h = require('./helpers');

const PLAIN = '<stroke tool="pen" ts="0ll" fn="" color="#1971c2ff" width="1.31" capStyle="round">60 60 200 60</stroke>';
const FOREIGN = {
  text: '<text font="Sans" size="12" x="100" y="200" color="#000000ff">typed in Zournal++</text>',
  image: '<image left="10" top="10" right="20" bottom="20">iVBORw0KGgo=</image>',
  teximage: '<teximage text="x^2" left="120" top="260" right="240" bottom="300">iVBORw0KGgo=</teximage>',
  dashed: '<stroke tool="pen" color="#ff0000ff" width="1.41" capStyle="round" style="dash">60 90 200 90</stroke>',
  filled: '<stroke tool="pen" color="#ff0000ff" width="1.41" fill="90" capStyle="round">60 120 200 120 60 120</stroke>',
  pressure: '<stroke tool="pen" color="#000000ff" width="1.41 0.7 1.1" capStyle="round">60 150 130 150 200 150</stroke>',
  flatCap: '<stroke tool="pen" color="#000000ff" width="1.41" capStyle="butt">60 180 200 180</stroke>',
  audio: '<stroke tool="pen" ts="42ll" fn="voice.ogg" color="#000000ff" width="1.41" capStyle="round">60 210 200 210</stroke>',
  whiteout: '<stroke tool="eraser" color="#ffffffff" width="8.5" capStyle="round">60 240 200 240</stroke>',
  unknown: '<futurething a="1"><inner/></futurething>',
};
const ALL_FOREIGN = Object.values(FOREIGN);

const readerLayer = (nodes) => `<layer name="PDF Reader">\n${nodes.join('\n')}\n</layer>`;
const load = (buf, n = 2) => h.codec.parseXoppBufferToStrokes(buf, { pdfPageCount: n });
const save = (buf, strokes, n = 2) => h.codec.mergePdfReaderStrokesIntoXopp(buf, 'doc.pdf', h.dims(n), strokes);
const layerBody = (buf) => /<layer name="PDF Reader">\n([\s\S]*?)\n<\/layer>/.exec(h.xmlOf(buf))[1].split('\n');

const mixedFile = () => h.gzipXopp(
  h.pageXml(1, `<layer/>\n${readerLayer([PLAIN, ...ALL_FOREIGN])}`) + h.pageXml(2, '<layer/>'),
);

test('only plain strokes in the reader layer belong to the reader', () => {
  const strokes = load(mixedFile()).strokesByPage[1];
  assert.strictEqual(strokes.filter((s) => s.origin === 'pdf-reader').length, 1);
  assert.strictEqual(strokes.filter((s) => s.origin === 'zournal').length, 5); // drawn, but not erasable here
  assert.strictEqual(load(mixedFile()).hasZournalContent, true);
});

test('drawing on page 2 leaves page 1 byte-identical', () => {
  const before = mixedFile();
  const strokes = { ...load(before).strokesByPage, 2: [h.readerStroke('new', 300)] };
  const page1 = (buf) => /<page[\s\S]*?<\/page>/.exec(h.xmlOf(buf))[0];
  assert.strictEqual(page1(save(before, strokes).buffer), page1(before));
});

test('drawing on the same page keeps every node verbatim and in order', () => {
  const before = mixedFile();
  const mine = load(before).strokesByPage[1];
  const body = layerBody(save(before, { 1: [...mine, h.readerStroke('new', 300)] }).buffer);
  assert.deepStrictEqual(body.slice(0, -1), [PLAIN, ...ALL_FOREIGN]);
  assert.match(body.at(-1), /^<stroke tool="pen"/);
});

test('erasing reader ink removes only the reader stroke', () => {
  const before = mixedFile();
  const rest = load(before).strokesByPage[1].filter((s) => s.origin !== 'pdf-reader');
  const result = save(before, { 1: rest });
  assert.deepStrictEqual(layerBody(result.buffer), ALL_FOREIGN);
  assert.strictEqual(result.hasAnyContent, true);
});

test('a page with only foreign content in the reader layer still counts as content', () => {
  const buf = h.gzipXopp(h.pageXml(1, `<layer/>\n${readerLayer([FOREIGN.text])}`));
  const result = save(buf, {}, 1);
  assert.strictEqual(result.hasAnyContent, true);
  assert.ok(h.xmlOf(result.buffer).includes(FOREIGN.text));
});

test('a stroke is recognised after Zournal++ rewrote its attributes', () => {
  const drawn = [
    h.readerStroke('pen', 100.123, { points: [[100.11, 200.37], [333.33, 444.44]] }),
    h.readerStroke('marker', 0, { tool: 'highlighter', color: '#FFD43B', width: 24, opacity: 0.36, points: [[100, 350], [450, 350]] }),
    h.readerStroke('dot', 0, { color: '#1A1D23', adaptiveInk: true, points: [[500, 500]] }),
  ];
  const first = save(h.gzipXopp(h.pageXml(1, '<layer/>')), { 1: drawn }, 1).buffer;
  // Zournal++ drops empty audio fields, shortens numbers and resets highlighter alpha.
  const rewritten = h.xmlOf(first)
    .replace(/ ts="0ll" fn=""/g, '')
    .replace(/(color="#ffd43b)[0-9a-f]{2}"/, '$17f"')
    .replace(/(\d+\.\d*?)0+(?=[ "<])/g, '$1').replace(/\.(?=[ "<])/g, '');
  assert.notStrictEqual(rewritten, h.xmlOf(first));
  const resaved = save(require('node:zlib').gzipSync(rewritten), { 1: drawn }, 1).buffer;
  assert.strictEqual(h.xmlOf(resaved), rewritten); // same ink, so nothing is rebuilt
});

test('stroke ids stay the same while other strokes come and go', () => {
  const buf = save(h.gzipXopp(h.pageXml(1, '<layer/>')), { 1: [h.readerStroke('a', 100), h.readerStroke('b', 200)] }, 1).buffer;
  const [a, b] = load(buf, 1).strokesByPage[1];
  const after = load(save(buf, { 1: [b] }, 1).buffer, 1).strokesByPage[1];
  assert.notStrictEqual(a.id, b.id);
  assert.deepStrictEqual(after.map((s) => s.id), [b.id]);
});

test('undoing an erase puts the stroke back in its old position', () => {
  const buf = save(h.gzipXopp(h.pageXml(1, '<layer/>')), { 1: [100, 200, 300].map((y) => h.readerStroke(`s${y}`, y)) }, 1).buffer;
  const all = load(buf, 1).strokesByPage[1];
  const erased = save(buf, { 1: [all[0], all[2]] }, 1).buffer;
  const undone = save(erased, { 1: all }, 1).buffer;
  assert.deepStrictEqual(load(undone, 1).strokesByPage[1].map((s) => s.id), all.map((s) => s.id));
});

test('emptying the reader layer removes it', () => {
  const buf = save(h.gzipXopp(h.pageXml(1, '<layer/>')), { 1: [h.readerStroke('a', 100)] }, 1).buffer;
  const result = save(buf, {}, 1);
  assert.strictEqual(h.xmlOf(result.buffer).includes('PDF Reader'), false);
  assert.strictEqual(result.hasAnyContent, false);
});
