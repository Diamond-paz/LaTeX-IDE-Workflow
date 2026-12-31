/* Ink is drawn on the pages that PDF.js shows or has a picture of. One picture for
   every page with ink would take gigabytes in a long document. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { PDFDocument } = require('pdf-lib');
const { gzipXopp, pageXml, startServer, tempDoc } = require('./helpers');
const { openViewer } = require('./viewer-browser');

const PAGES = [1, 2, 3, 4, 5];
const stroke = (y) => `<stroke tool="pen" color="#ff0000ff" width="6">100 ${y} 400 ${y}</stroke>`;
const notes = (ys) => gzipXopp(PAGES.map((p) => pageXml(p, `<layer>\n${ys.map(stroke).join('\n')}\n</layer>`)).join(''));

/** What each page shows: 0 without a picture for ink, otherwise the number of its strokes that are visible in it */
const INK_ON_PAGES = `[...document.querySelectorAll('.page')].map((page) => {
  const canvas = page.querySelector('canvas.doq-ink-pen-canvas');
  if (!canvas) return 0;
  const column = canvas.getContext('2d').getImageData(canvas.width * 0.4, 0, 1, canvas.height).data;
  let strokes = 0;
  for (let i = 3, inside = false; i < column.length; i += 4) {
    if (column[i] > 128 && !inside) strokes++;
    inside = column[i] > 128;
  }
  return strokes;
})`;

async function openNotes(t) {
  const doc = tempDoc(t);
  const pdf = await PDFDocument.create();
  for (const _ of PAGES) pdf.addPage([595.28, 841.89]);
  fs.writeFileSync(doc.pdf, await pdf.save());
  fs.writeFileSync(doc.xopp, notes([200]));
  const { port } = await startServer(t);
  const v = await openViewer(t, { ink: { port, uri: doc.uri } });
  if (!v) return {};
  const until = async (expected, what) => {
    let seen;
    for (let i = 0; i < 100; i++) {
      seen = await v.evaluate(INK_ON_PAGES);
      if (String(seen) === String(expected)) return;
      await v.sleep(50);
    }
    assert.deepEqual(seen, expected, what);
  };
  await until([1, 1, 1, 1, 1], 'every page of a viewer that does not tell what it shows');
  // Pages 1 and 2 are drawn, page 3 is in view and waits for its turn, page 4 and 5 are further down
  await v.evaluate(`(() => {
    const pages = [3, 3, 0, 0, 0].map((renderingState) => ({ renderingState, canvas: null }));
    Object.assign(PDFViewerApplication.pdfViewer, { getPageView: (i) => pages[i], _getVisiblePages: () => ({ ids: new Set([2, 3]) }) });
    window.pages = pages;
    window.emit = (name, event) => PDFViewerApplication.eventBus.handlers[name].forEach((handler) => handler(event));
  })()`);
  return { v, doc, until };
}

test('only the pages in use have a picture of their ink', async (t) => {
  const { v, doc, until } = await openNotes(t);
  if (!v) return;
  fs.writeFileSync(doc.xopp, notes([200, 400]));
  await until([2, 2, 2, 0, 0], 'new ink from Zournal++');

  // PDF.js draws page 4: the ink comes with it, in its latest state
  await v.evaluate("pages[3].renderingState = 3, emit('pagerendered', { pageNumber: 4 })");
  await until([2, 2, 2, 2, 0], 'a page that has just been drawn');

  // A page that is drawn again still shows its old picture
  await v.evaluate("Object.assign(pages[0], { renderingState: 0, canvas: document.createElement('canvas') }), document.dispatchEvent(new CustomEvent('doq:theme-changed'))");
  await until([2, 2, 2, 2, 0], 'another theme');

  // PDF.js has dropped page 2, which is out of view
  await v.evaluate("Object.assign(pages[1], { renderingState: 0 }), PDFViewerApplication.pdfViewer._getVisiblePages = () => ({ ids: new Set([3, 4]) })");
  fs.writeFileSync(doc.xopp, notes([200, 400, 600]));
  await until([3, 0, 3, 3, 0], 'pages that are no longer in use');
  await v.evaluate("pages[1].renderingState = 3, emit('pagerendered', { pageNumber: 2 })");
  await until([3, 3, 3, 3, 0], 'and that come back');
  assert.deepEqual(v.errors, []);
});

test('drawing and undo work on a page whose picture is not ready yet', async (t) => {
  const { v, until } = await openNotes(t);
  if (!v) return;
  await v.evaluate("PDFViewerApplication.pdfViewer._getVisiblePages = () => ({ ids: new Set([1]) }), pages[0].renderingState = 0, __doqInkApi.setTool('pen')");
  await v.down(300, 300);
  for (let y = 310; y <= 330; y += 10) await v.move(480, y, { buttons: 1 });
  await v.up(480, 330);
  const count = () => v.evaluate(`${INK_ON_PAGES}[0]`);
  assert.equal(await count(), 2);
  await v.evaluate('__doqInkApi.undo()');
  await until([1, 1, 1, 1, 1], 'after undo, the other pages stay as they were');
  assert.deepEqual(v.errors, []);
});
