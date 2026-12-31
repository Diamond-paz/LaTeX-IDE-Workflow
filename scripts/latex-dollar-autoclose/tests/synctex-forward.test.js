/* Forward search: what the IDE sends to a running Zournal++, and which viewers are open. */
'use strict';

const assert = require('node:assert');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');

const { requestZournalForwardSearch, isPdfReaderOpen } = require('../ink-server');

const onWindows = { skip: process.platform === 'win32' ? false : 'named pipes are used on Windows only' };
const newPipe = () => `\\\\.\\pipe\\zournalpp-test-${process.pid}-${Math.random().toString(36).slice(2)}`;

/** A Zournal++ that gives this answer to a complete request; without one it closes the connection, like older versions */
async function fakeZournal(t, answer) {
  const pipe = newPipe();
  const requests = [];
  const server = net.createServer((socket) => {
    let text = '';
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      text += chunk;
      if (!text.includes('\n')) return;
      requests.push(text);
      if (answer) socket.write(answer);
      else socket.destroy();
    });
  }).listen(pipe);
  t.after(() => server.close());
  await once(server, 'listening');
  return { pipe, requests };
}

test('the position goes to Zournal++ as one line', onWindows, async (t) => {
  const { pipe, requests } = await fakeZournal(t, 'shown\n');
  const file = 'C:\\My Papers\\שיעור 1\\main.tex';
  assert.strictEqual(await requestZournalForwardSearch({ file, line: 12, column: 3 }, pipe), true);
  assert.deepStrictEqual(requests, [`synctex-forward\t12\t3\t${file}\n`]);
});

test('Zournal++ tells if no open tab has the PDF', onWindows, async (t) => {
  const { pipe } = await fakeZournal(t, 'not-open\n');
  assert.strictEqual(await requestZournalForwardSearch({ file: 'C:\\main.tex', line: 1, column: 1 }, pipe), false);
});

test('an older Zournal++ that does not answer got the request', onWindows, async (t) => {
  const { pipe, requests } = await fakeZournal(t, null);
  assert.strictEqual(await requestZournalForwardSearch({ file: 'C:\\main.tex', line: 1, column: 1 }, pipe), true);
  assert.strictEqual(requests.length, 1);
});

test('without Zournal++ nothing happens', onWindows, async () => {
  assert.strictEqual(await requestZournalForwardSearch({ file: 'C:\\main.tex', line: 1, column: 1 }, newPipe()), false);
});

test('a document without a path is not sent', async () => {
  assert.strictEqual(await requestZournalForwardSearch({ file: 'Untitled-1', line: 1, column: 1 }, newPipe()), false);
  assert.strictEqual(await requestZournalForwardSearch({ file: '', line: 1, column: 1 }, newPipe()), false);
});

/** The parts of the editor and of LaTeX Workshop that tell which readers are open */
function editorWith({ clients = 0, tabs = [], viewer = 'tab', loaded = true, installed = true, root = 'C:\\ws\\main.tex' }) {
  const uri = (file) => ({ fsPath: file, toString: () => `file:///${file.replace(/\\/g, '/')}` });
  const extensionPath = 'C:\\Ext\\james-yu.latex-workshop-1.0.0';
  const src = path.join(extensionPath, 'out', 'src').replace(/^C/, 'c'); // The drive letter differs in reality, too
  const pdfs = new Map([['C:\\ws\\main.pdf', new Set(Array(clients).keys())]]);
  const modules = {
    [path.join(src, 'lw.js')]: { exports: { lw: {
      root: { file: { path: root } },
      file: { toUri: uri, getPdfPath: (tex) => tex.replace(/\.tex$/, '.pdf') },
    } } },
    [path.join(src, 'preview', 'viewer', 'pdfviewermanager.js')]: { exports: { getClients: (pdf) => pdfs.get(pdf.fsPath) } },
  };
  const input = (tab) => (tab.tex ? { uri: uri(tab.tex) } : { viewType: tab.viewType || 'latex-workshop-pdf-hook', ...(tab.pdf ? { uri: uri(tab.pdf) } : {}) });
  return [{
    extensions: { getExtension: () => (installed ? { extensionPath } : undefined) },
    workspace: { getConfiguration: () => ({ get: () => viewer }) },
    window: { tabGroups: { all: [{ tabs: [] }, { tabs: tabs.map((tab) => ({ label: tab.label || '', input: input(tab) })) }] } },
  }, loaded ? modules : {}];
}

test('the reader is open if LaTeX Workshop has one for the PDF of the document', () => {
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 1 })), true);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 1, viewer: 'browser' })), true);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 0, tabs: [{ tex: 'C:\\ws\\main.tex' }] })), false);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 0, viewer: 'browser' })), false);
  // The PDF of another document does not count
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 1, root: 'C:\\ws\\other.tex' })), false);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ tabs: [{ pdf: 'C:\\ws\\other.pdf' }] })), false);
});

test('a tab that was restored but not shown yet counts as open', () => {
  assert.strictEqual(isPdfReaderOpen(...editorWith({ tabs: [{ pdf: 'C:\\ws\\main.pdf' }] })), true);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ tabs: [{ viewType: 'mainThreadWebview-latex-workshop-pdf', label: 'main.pdf' }] })), true);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ tabs: [{ viewType: 'mainThreadWebview-latex-workshop-pdf', label: 'other.pdf' }] })), false);
});

test('without the list of LaTeX Workshop the tabs decide', () => {
  assert.strictEqual(isPdfReaderOpen(...editorWith({ loaded: false })), false);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ loaded: false, tabs: [{ pdf: 'C:\\ws\\main.pdf' }] })), true);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ clients: 1, root: null })), false);
  assert.strictEqual(isPdfReaderOpen(...editorWith({ installed: false, clients: 1 })), false);
  // Another program as viewer: LaTeX Workshop decides
  assert.strictEqual(isPdfReaderOpen(...editorWith({ viewer: 'external' })), true);
});
