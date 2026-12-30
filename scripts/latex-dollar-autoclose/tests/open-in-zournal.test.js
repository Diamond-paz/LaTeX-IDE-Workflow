/* "Open in Zournal++" closes the tab of that PDF, and no other. */
'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

/** Anything of an API that does not matter here: every property and every call gives another one */
const anything = () => new Proxy(function stub() {}, {
  get: (_, key) => (key === 'then' || typeof key === 'symbol' ? undefined : anything()),
  apply: anything,
  construct: anything,
});

/** The extension with the given tabs. Returns what the viewer calls, and the labels of the tabs that were closed. */
function activateWith(tabs) {
  const closed = [];
  const started = [];
  let hooks;
  const vscode = new Proxy({
    window: new Proxy({
      tabGroups: {
        all: [{ tabs }],
        close: async (list) => { closed.push(...list.map((tab) => tab.name)); },
        onDidChangeTabGroups: anything(),
      },
    }, { get: (target, key) => target[key] ?? anything() }),
    workspace: new Proxy({
      getConfiguration: () => ({ get: (key) => (key === 'zournalExecutablePath' ? process.execPath : undefined) }),
    }, { get: (target, key) => target[key] ?? anything() }),
  }, { get: (target, key) => target[key] ?? anything() });
  const replaced = {
    vscode,
    './ink-server': { startInkServer: (_port, given) => { hooks = given; return { dispose() {} }; } },
    child_process: {
      execFile() {},
      spawn(exe, args) {
        started.push(args);
        const child = Object.assign(new EventEmitter(), { pid: 1, unref() {} });
        setImmediate(() => child.emit('spawn'));
        return child;
      },
    },
  };
  const load = Module._load;
  Module._load = function patched(request, ...rest) {
    return Object.hasOwn(replaced, request) ? replaced[request] : load.call(this, request, ...rest);
  };
  const file = require.resolve('../extension');
  try {
    delete require.cache[file];
    const setTimeoutBefore = global.setTimeout;
    global.setTimeout = () => 0; // It looks after LaTeX Workshop a moment later
    try {
      require('../extension').activate({ subscriptions: [], extensionPath: __dirname });
    } finally {
      global.setTimeout = setTimeoutBefore;
    }
  } finally {
    Module._load = load;
    delete require.cache[file];
  }
  return { hooks, closed, started };
}

const reader = (label) => ({ name: `reader ${label}`, label, input: { viewType: 'mainThreadWebview-latex-workshop-pdf' } });
const file = (fsPath, viewType) => ({ name: `file ${path.basename(fsPath)}`, label: path.basename(fsPath), input: { viewType, uri: { fsPath } } });

test('only the tab of the PDF that opens in Zournal++ is closed', async () => {
  const dir = path.resolve('notes');
  const pdf = path.join(dir, 'a.pdf');
  const { hooks, closed, started } = activateWith([
    reader('a.pdf'), reader('beta.pdf'), reader('a.pdf.pdf'), reader('Lecture a.pdf'), reader('a_annotated.pdf'),
    file(path.join(dir, 'a.tex')), file(path.join(dir, 'other', 'a.pdf'), 'latex-workshop-pdf-hook'), file(pdf, 'latex-workshop-pdf-hook'),
    { name: 'other view', label: 'a.pdf', input: { viewType: 'mainThreadWebview-something' } }, { name: 'without input', label: 'a.pdf' },
  ]);
  assert.equal(await hooks.onOpenInZournal(pdf, 3), true);
  assert.deepEqual(started, [['--page=3', pdf]]);
  assert.deepEqual(closed, ['reader a.pdf', 'file a.pdf']);
});

test('capital letters in the name do not matter', async () => {
  const { hooks, closed } = activateWith([reader('Main.PDF'), reader('Domain.pdf')]);
  await hooks.onOpenInZournal(path.resolve('main.pdf'), 1);
  assert.deepEqual(closed, ['reader Main.PDF']);
});
