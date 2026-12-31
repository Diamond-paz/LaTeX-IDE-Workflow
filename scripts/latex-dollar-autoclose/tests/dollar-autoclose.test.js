'use strict';

const assert = require('node:assert');
const test = require('node:test');

const { decideDollarEdit, extractLocalParagraphLines, countUnescapedDollars } = require('../dollar-logic');

function applyDecision(textBefore, col, keyEvent, lastAutoClosedSingle = null) {
  const linesBefore = textBefore.split('\n');
  let line = 0;
  let rem = col;
  while (line < linesBefore.length - 1 && rem > linesBefore[line].length) {
    rem -= linesBefore[line].length + 1;
    line++;
  }
  const lnText = linesBefore[line];
  let linesAfter = linesBefore.slice();
  let rangeLength = 0;
  let changeText = '';

  if (keyEvent === 'autoclose') {
    linesAfter[line] = lnText.slice(0, rem) + '$$' + lnText.slice(rem);
    rangeLength = 0;
    changeText = '$$';
  } else if (keyEvent === 'overtype') {
    assert.strictEqual(lnText[rem], '$', `expected '$' at col ${rem} in ${JSON.stringify(lnText)}`);
    rangeLength = 1;
    changeText = '$';
  } else if (keyEvent === 'backspace') {
    linesAfter[line] = lnText.slice(0, rem - 1) + lnText.slice(rem);
    rem = rem - 1;
    rangeLength = 1;
    changeText = '';
  }

  const decision = decideDollarEdit({
    linesAfter,
    line,
    col: rem,
    rangeLength,
    changeText,
    lastAutoClosedSingle,
  });

  // Compute resulting line text & cursor column
  let outLine = linesAfter[line];
  let cursorCol = rem + (changeText === '$$' ? 1 : changeText === '$' ? 1 : 0);
  if (decision.action === 'collapse-to-single' || decision.action === 'symmetric-backspace') {
    outLine = outLine.slice(0, decision.deleteStart) + outLine.slice(decision.deleteEnd);
    cursorCol = decision.cursorCol;
  } else if (decision.action === 'upgrade-to-display') {
    outLine = outLine.slice(0, decision.insertCol) + '$$' + outLine.slice(decision.insertCol);
    cursorCol = decision.insertCol;
  } else if (decision.action === 'insert-dollar') {
    outLine = outLine.slice(0, decision.insertCol) + '$' + outLine.slice(decision.insertCol);
    cursorCol = decision.cursorCol;
  }
  return { decision, outLine, cursorCol, linesAfter };
}

test('countUnescapedDollars skips escaped dollars and splits $$ vs $', () => {
  assert.deepStrictEqual(countUnescapedDollars(String.raw`\$5 and $x$ and $$y$$`), { singleCount: 2, doubleCount: 2 });
  assert.deepStrictEqual(countUnescapedDollars('$$x$'), { singleCount: 1, doubleCount: 1 });
});

test('left-only lone $: collapses auto-closed $$ to single $', () => {
  const r = applyDecision('Let $x + 1', 'Let $x + 1'.length, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, 'Let $x + 1$');
  assert.strictEqual(r.cursorCol, 'Let $x + 1$'.length);
});

test('left-only lone $ followed by prose and valid $y$: collapses to single $', () => {
  const src = 'Let $x + 1 and $y$';
  const r = applyDecision(src, 'Let $x + 1'.length, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, 'Let $x + 1$ and $y$');
});

test('left-only lone $ followed by a second $ never produces $$$$', () => {
  const r1 = applyDecision('Let $x + 1', 'Let $x + 1'.length, 'autoclose');
  assert.strictEqual(r1.outLine, 'Let $x + 1$');
  assert.strictEqual(r1.decision.trackCol, undefined);
  // Now balanced: typing `$` opens a fresh pair `$|$`, never `$$$$`
  const r2 = applyDecision(r1.outLine, r1.cursorCol, 'autoclose');
  assert.strictEqual(r2.decision.action, 'keep-autoclose');
  assert.strictEqual(r2.outLine, 'Let $x + 1$$$');
});

test('right-only lone $ before space: collapses to single $', () => {
  const src = 'Let  x + 1$';
  const r = applyDecision(src, 4, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, 'Let $ x + 1$');
  assert.strictEqual(r.cursorCol, 5);
});

test('right-only lone $ before backslash command: collapses to single $', () => {
  const src = 'Let \\alpha$';
  const r = applyDecision(src, 4, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, 'Let $\\alpha$');
});

test('right-only lone $ after valid $a$: collapses to single $', () => {
  const src = '$a$ and  \\beta$';
  const r = applyDecision(src, 8, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, '$a$ and $ \\beta$');
});

test('half-display right ($$x + 1$| + $) produces $$x + 1$$|', () => {
  const src = '$$x + 1$';
  const r = applyDecision(src, src.length, 'autoclose');
  assert.strictEqual(r.decision.action, 'collapse-to-single');
  assert.strictEqual(r.outLine, '$$x + 1$$');
});

test('half-display left (|$x + 1$$ + overtype $) inserts missing $ to give $$|x + 1$$', () => {
  const src = '$x + 1$$';
  const r = applyDecision(src, 0, 'overtype');
  assert.strictEqual(r.decision.action, 'insert-dollar');
  assert.strictEqual(r.outLine, '$$x + 1$$');
  assert.strictEqual(r.cursorCol, 2);
});

test('unclosed display $$x + 1| + 1st $ + 2nd $ yields $$x + 1$$| (never $$$$)', () => {
  const r1 = applyDecision('$$x + 1', 7, 'autoclose');
  assert.strictEqual(r1.decision.action, 'collapse-to-single');
  assert.strictEqual(r1.outLine, '$$x + 1$');
  const r2 = applyDecision(r1.outLine, r1.cursorCol, 'autoclose');
  assert.strictEqual(r2.decision.action, 'collapse-to-single');
  assert.strictEqual(r2.outLine, '$$x + 1$$');
});

test('valid fresh inline $ -> $|$ and immediate 2nd $ -> $$|$$ still works', () => {
  const r1 = applyDecision('Let ', 4, 'autoclose');
  assert.strictEqual(r1.decision.action, 'keep-autoclose');
  assert.strictEqual(r1.outLine, 'Let $$');
  assert.strictEqual(r1.cursorCol, 5);
  const r2 = applyDecision(r1.outLine, r1.cursorCol, 'overtype', { line: 0, col: 5 });
  assert.strictEqual(r2.decision.action, 'upgrade-to-display');
  assert.strictEqual(r2.outLine, 'Let $$$$');
  assert.strictEqual(r2.cursorCol, 6);
});

test('valid overtypes $x|$ and $$x|$$ stay noop', () => {
  const r1 = applyDecision('$x$', 2, 'overtype');
  assert.strictEqual(r1.decision.action, 'noop');
  const r2 = applyDecision('$$x$$', 3, 'overtype');
  assert.strictEqual(r2.decision.action, 'noop');
});

test('symmetric Backspace at $$|$$ -> $|$', () => {
  const r = applyDecision('$$$$', 2, 'backspace');
  assert.strictEqual(r.decision.action, 'symmetric-backspace');
  assert.strictEqual(r.outLine, '$$');
  assert.strictEqual(r.cursorCol, 1);
});

test('escaped \\$ and % comment $ do not distort parity', () => {
  const src = 'Price \\$5 and % lone $ in comment\nNext ';
  const r = applyDecision(src, src.length, 'autoclose');
  assert.strictEqual(r.decision.action, 'keep-autoclose');
  assert.strictEqual(r.outLine, 'Next $$');
});

test('extractLocalParagraphLines matches full-document decideDollarEdit decisions', () => {
  const docLines = [
    'First paragraph with lone $unclosed',
    '',
    '\\begin{solution}',
    'Line with $x + 1$$',
    '\\end{solution}',
    '',
    'Unrelated tail $y$',
  ];
  const full = decideDollarEdit({
    linesAfter: docLines,
    line: 3,
    col: 'Line with $x + 1'.length,
    rangeLength: 0,
    changeText: '$$',
    lastAutoClosedSingle: null,
  });
  const { lines: local, localLine } = extractLocalParagraphLines((i) => docLines[i], docLines.length, 3);
  assert.deepStrictEqual(local, ['Line with $x + 1$$']);
  assert.strictEqual(localLine, 0);
  const sliced = decideDollarEdit({
    linesAfter: local,
    line: localLine,
    col: 'Line with $x + 1'.length,
    rangeLength: 0,
    changeText: '$$',
    lastAutoClosedSingle: null,
  });
  assert.deepStrictEqual(sliced, full);
});
