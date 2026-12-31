'use strict';

const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return {};
  return origLoad.apply(this, arguments);
};
const {
  GREEK_LETTERS,
  MATH_WRAPPERS,
  matchCompletionTrigger,
} = require('../extension');
Module._load = origLoad;

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SYNC_PY = path.join(REPO_ROOT, 'scripts', 'sync-snippets.py');

function loadInlineSnippets(t) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paz-macros-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const outPath = path.join(tmpDir, 'inline.json');
  const py = `
import json, sys, importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location("sync_snippets", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
Path(sys.argv[2]).write_text(json.dumps(mod.build_inline_snippets(), ensure_ascii=False), encoding="utf-8")
`;
  execFileSync('python', ['-c', py, SYNC_PY, outPath], { encoding: 'utf8' });
  return JSON.parse(fs.readFileSync(outPath, 'utf8'));
}

test('kappa trigger is renamed from kap to kapp', () => {
  const greekPrefixes = GREEK_LETTERS.map((g) => g[0]);
  assert.ok(greekPrefixes.includes('kapp'), 'expected kapp trigger');
  assert.ok(!greekPrefixes.includes('kap'), 'old kap trigger should be removed');
});

test('zero duplicate prefixes across GREEK_LETTERS, MATH_WRAPPERS, and INLINE_SNIPPETS', (t) => {
  const inline = loadInlineSnippets(t);
  const all = [
    ...GREEK_LETTERS.map((g) => g[0]),
    ...MATH_WRAPPERS.map((w) => w.prefix),
    ...Object.values(inline).map((s) => s.prefix),
  ];
  const seen = new Set();
  const dups = [];
  for (const p of all) {
    if (seen.has(p)) dups.push(p);
    seen.add(p);
  }
  assert.deepStrictEqual(dups, [], `duplicate prefixes found: ${dups.join(', ')}`);
});

test('matchCompletionTrigger handles symbolic and alpha triggers without false positives', () => {
  assert.deepStrictEqual(matchCompletionTrigger('x <='), { typed: '<=', startCol: 2 });
  assert.deepStrictEqual(matchCompletionTrigger('x >='), { typed: '>=', startCol: 2 });
  assert.deepStrictEqual(matchCompletionTrigger('x !member'), { typed: '!member', startCol: 2 });
  assert.deepStrictEqual(matchCompletionTrigger('Emb'), { typed: 'Emb', startCol: 0 });
  assert.deepStrictEqual(matchCompletionTrigger('Union'), { typed: 'Union', startCol: 0 });
  assert.deepStrictEqual(matchCompletionTrigger('kapp'), { typed: 'kapp', startCol: 0 });
  assert.strictEqual(matchCompletionTrigger('a ='), null);
  assert.strictEqual(matchCompletionTrigger('n!'), null);
  assert.strictEqual(matchCompletionTrigger('\\lam'), null);
  assert.strictEqual(matchCompletionTrigger('\\leq'), null);
});

test('new math, set, relation, and indexed-operator snippets have exact tabstops', () => {
  const byPrefix = new Map(MATH_WRAPPERS.map((w) => [w.prefix, w]));

  assert.strictEqual(byPrefix.get('set').mathSnippet, '\\\\{ $1 \\\\\\}$0');
  assert.strictEqual(byPrefix.get('set').textSnippet, '\\$\\\\{ $1 \\\\\\}\\$$0');
  assert.strictEqual(byPrefix.get('deg').mathSnippet, '\\\\deg_{$1}{$2}$0');
  assert.strictEqual(byPrefix.get('Emb').mathSnippet, '\\\\hookrightarrow$0');
  assert.strictEqual(byPrefix.get('member').mathSnippet, '\\\\in$0');
  assert.strictEqual(byPrefix.get('!member').mathSnippet, '\\\\notin$0');
  assert.strictEqual(byPrefix.get('sub').mathSnippet, '\\\\subset$0');
  assert.strictEqual(byPrefix.get('subeq').mathSnippet, '\\\\subseteq$0');
  assert.strictEqual(byPrefix.get('<=').mathSnippet, '\\\\leq$0');
  assert.strictEqual(byPrefix.get('>=').mathSnippet, '\\\\geq$0');
  assert.strictEqual(byPrefix.get('prec').mathSnippet, '\\\\prec$0');
  assert.strictEqual(byPrefix.get('succ').mathSnippet, '\\\\succ$0');
  assert.strictEqual(byPrefix.get('preceq').mathSnippet, '\\\\preccurlyeq$0');
  assert.strictEqual(byPrefix.get('succeq').mathSnippet, '\\\\succcurlyeq$0');

  const indexed = [
    ['union', 'Union', '\\\\cup$0', '\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['cup', 'Cup', '\\\\cup$0', '\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['cap', 'Cap', '\\\\cap$0', '\\\\bigcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['sunion', 'Sunion', '\\\\sqcup$0', '\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['scup', 'Scup', '\\\\sqcup$0', '\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['scap', 'Scap', '\\\\sqcap$0', '\\\\bigsqcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
    ['punion', 'Punion', '\\\\uplus$0', '\\\\biguplus_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0'],
  ];
  for (const [bin, idx, binSnip, idxSnip] of indexed) {
    assert.strictEqual(byPrefix.get(bin).mathSnippet, binSnip, `bad binary snippet for ${bin}`);
    assert.strictEqual(byPrefix.get(idx).mathSnippet, idxSnip, `bad indexed snippet for ${idx}`);
  }
  assert.match(byPrefix.get('Scap').detailMath, /stmaryrd/);

  // Removed old triggers & unrequested triggers must NOT exist
  for (const removed of ['inter', 'Inter', 'sinter', 'Sinter', 'mod', 'pmod']) {
    assert.strictEqual(byPrefix.has(removed), false, `unexpected trigger still present: ${removed}`);
  }

  // New blackboard-bold, extrema & integral shortcuts
  assert.strictEqual(byPrefix.get('NN').mathSnippet, '\\\\mathbb{N}$0');
  assert.strictEqual(byPrefix.get('FF').mathSnippet, '\\\\mathbb{F}$0');
  assert.strictEqual(byPrefix.get('min').mathSnippet, '\\\\min$0');
  assert.strictEqual(byPrefix.get('Min').mathSnippet, '\\\\min_{${1}} ${2}$0');
  assert.strictEqual(byPrefix.get('max').mathSnippet, '\\\\max$0');
  assert.strictEqual(byPrefix.get('Max').mathSnippet, '\\\\max_{${1}} ${2}$0');
  assert.strictEqual(byPrefix.get('int').mathSnippet, '\\\\int ${1:f(x)} \\\\, d${2:x}$0');
  assert.strictEqual(byPrefix.get('Int').mathSnippet, '\\\\int_{${1:a}}^{${2:b}} ${3:f(x)} \\\\, d${4:x}$0');
});

test('all 9 new inline snippets exist with clean bodies', (t) => {
  const inline = loadInlineSnippets(t);
  const byPrefix = new Map(Object.values(inline).map((s) => [s.prefix, s]));
  for (const p of ['question', 'solution', 'wlog', 'Wlog', 'Gold', 'elf', 'gelf', 'underline', 'term']) {
    assert.ok(byPrefix.has(p), `missing inline snippet ${p}`);
  }
  assert.strictEqual(byPrefix.get('wlog').body, 'w.l.o.g$0');
  assert.strictEqual(byPrefix.get('Wlog').body, 'Without loss of generality$0');
});
