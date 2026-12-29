/* Forward search: what the IDE sends to a running Zournal++. */
'use strict';

const assert = require('node:assert');
const { once } = require('node:events');
const net = require('node:net');
const test = require('node:test');

const { requestZournalForwardSearch } = require('../ink-server');

const onWindows = { skip: process.platform === 'win32' ? false : 'named pipes are used on Windows only' };
const newPipe = () => `\\\\.\\pipe\\zournalpp-test-${process.pid}-${Math.random().toString(36).slice(2)}`;

test('the position goes to Zournal++ as one line', onWindows, async (t) => {
  const pipe = newPipe();
  const server = net.createServer().listen(pipe);
  t.after(() => server.close());
  await once(server, 'listening');
  const received = once(server, 'connection').then(async ([socket]) => {
    let text = '';
    for await (const chunk of socket) text += chunk;
    return text;
  });
  const file = 'C:\\My Papers\\שיעור 1\\main.tex';
  assert.strictEqual(await requestZournalForwardSearch({ file, line: 12, column: 3 }, pipe), true);
  assert.strictEqual(await received, `synctex-forward\t12\t3\t${file}\n`);
});

test('without Zournal++ nothing happens', onWindows, async () => {
  assert.strictEqual(await requestZournalForwardSearch({ file: 'C:\\main.tex', line: 1, column: 1 }, newPipe()), false);
});

test('a document without a path is not sent', async () => {
  assert.strictEqual(await requestZournalForwardSearch({ file: 'Untitled-1', line: 1, column: 1 }, newPipe()), false);
  assert.strictEqual(await requestZournalForwardSearch({ file: '', line: 1, column: 1 }, newPipe()), false);
});
