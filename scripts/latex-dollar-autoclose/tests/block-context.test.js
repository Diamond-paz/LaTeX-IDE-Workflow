'use strict';

const assert = require('node:assert');
const test = require('node:test');

const { getEnclosingEnvironments, getInlineInsertionContext } = require('../block-context');

test('blank line inside itemize nested in solution requests item prefix', () => {
  const doc = [
    '\\begin{solution}',
    '  \\begin{itemize}',
    '    ',
    '  \\end{itemize}',
    '\\end{solution}',
  ].join('\n');
  const offset = doc.indexOf('    \n') + 4;
  const ctx = getInlineInsertionContext(doc, offset);
  assert.deepStrictEqual(ctx.enclosingEnvs.map((e) => e.env), ['solution', 'itemize']);
  assert.strictEqual(ctx.innermostEnv, 'itemize');
  assert.strictEqual(ctx.inList, true);
  assert.strictEqual(ctx.inMath, false);
  assert.strictEqual(ctx.needsItemPrefix, true);
  assert.strictEqual(ctx.lineIndent, '    ');
});

test('mid-item line inside itemize does NOT request another item prefix', () => {
  const doc = [
    '\\begin{solution}',
    '  \\begin{itemize}',
    '    \\item First step ',
    '  \\end{itemize}',
    '\\end{solution}',
  ].join('\n');
  const offset = doc.indexOf('First step ') + 'First step '.length;
  const ctx = getInlineInsertionContext(doc, offset);
  assert.strictEqual(ctx.inList, true);
  assert.strictEqual(ctx.needsItemPrefix, false);
});

test('nested enumerate inside question tracks full environment stack', () => {
  const doc = [
    '\\begin{question}',
    '  \\begin{enumerate}',
    '    \\item Part (a)',
    '  \\end{enumerate}',
    '\\end{question}',
  ].join('\n');
  const offset = doc.indexOf('Part (a)') + 8;
  const envs = getEnclosingEnvironments(doc.slice(0, offset));
  assert.deepStrictEqual(envs.map((e) => e.env), ['question', 'enumerate']);
});

test('closed itemize followed by prose is not inList', () => {
  const doc = [
    '\\begin{itemize}',
    '  \\item A',
    '\\end{itemize}',
    'After list ',
  ].join('\n');
  const ctx = getInlineInsertionContext(doc, doc.length);
  assert.strictEqual(ctx.inList, false);
  assert.strictEqual(ctx.innermostEnv, null);
  assert.strictEqual(ctx.needsItemPrefix, false);
});

test('align* inside solution reports inMath and innermostEnv align*', () => {
  const doc = [
    '\\begin{solution}',
    '  \\begin{align*}',
    '    x &= 1',
    '  \\end{align*}',
    '\\end{solution}',
  ].join('\n');
  const offset = doc.indexOf('x &= 1') + 2;
  const ctx = getInlineInsertionContext(doc, offset);
  assert.strictEqual(ctx.inMath, true);
  assert.strictEqual(ctx.inList, false);
  assert.strictEqual(ctx.innermostEnv, 'align*');
  assert.deepStrictEqual(ctx.enclosingEnvs.map((e) => e.env), ['solution', 'align*']);
});

test('commented-out \\begin{itemize} is ignored', () => {
  const doc = [
    '% \\begin{itemize}',
    'Plain text ',
  ].join('\n');
  const ctx = getInlineInsertionContext(doc, doc.length);
  assert.strictEqual(ctx.inList, false);
  assert.strictEqual(ctx.enclosingEnvs.length, 0);
});
