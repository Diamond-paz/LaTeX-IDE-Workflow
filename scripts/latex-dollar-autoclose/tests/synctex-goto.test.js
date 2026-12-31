/* Reverse search: the SyncTeX result format and the jump message to the IDE. */
'use strict';

const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const h = require('./helpers');

const has = (cmd) => !spawnSync(cmd, ['--version'], { stdio: 'ignore' }).error;
const texReady = has('pdflatex') && has('synctex');

test('synctex edit returns a file and a line', { skip: texReady ? false : 'pdflatex or synctex not installed' }, (t) => {
  const dir = h.tempDir(t);
  fs.writeFileSync(path.join(dir, 'doc.tex'), '\\documentclass{article}\n\\begin{document}\nFirst line.\n\nSecond line.\n\\end{document}\n');
  execFileSync('pdflatex', ['-synctex=1', '-interaction=batchmode', 'doc.tex'], { cwd: dir, stdio: 'ignore', timeout: 60000 });
  const out = execFileSync('synctex', ['edit', '-o', `1:150:130:${path.join(dir, 'doc.pdf')}`], { encoding: 'utf8' });
  assert.match(out, /SyncTeX result begin/);
  assert.match(out, /^Input:.*doc\.tex\s*$/m);
  assert.match(out, /^Line:[1-9]\d*\s*$/m);
});

test('synctex_goto passes file, line and column to the IDE hook', async (t) => {
  const calls = [];
  const { port } = await h.startServer(t, { onSyncTexGoto: async (...args) => { calls.push(args); return true; } });
  const c = await h.connect(t, port);
  c.send({ type: 'synctex_goto', file: 'chapter.tex', line: 12, column: 3 });
  await c.waitFor('synctex_ok');
  assert.deepStrictEqual(calls, [['chapter.tex', 12, 3]]);

  c.send({ type: 'synctex_goto', file: '' });
  await c.waitFor('error');
  assert.strictEqual(calls.length, 1);
});
