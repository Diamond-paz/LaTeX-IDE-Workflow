/* ==========================================================================
   dollar-logic.js — Smart Single-Sided $ / $$ Auto-Close & Overtype Logic
   Pure helper module (no VS Code dependency) for deterministic unit testing.
   ========================================================================== */

'use strict';

/**
 * Return true if column `col` on `lineText` lies inside an unescaped `%` comment.
 * @param {string} lineText
 * @param {number} col
 * @returns {boolean}
 */
function isPositionInComment(lineText, col) {
  let i = 0;
  const limit = Math.min(col, lineText.length);
  while (i < limit) {
    const ch = lineText[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '%') return true;
    i++;
  }
  return false;
}

/**
 * Strip an unescaped `%...` comment tail from a single line.
 * @param {string} lineText
 * @returns {string}
 */
function stripLineComment(lineText) {
  let i = 0;
  while (i < lineText.length) {
    const ch = lineText[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '%') return lineText.slice(0, i);
    i++;
  }
  return lineText;
}

function isParagraphBoundary(lineText) {
  const stripped = stripLineComment(lineText).trim();
  if (stripped === '') return true;
  if (/^\\(?:begin|end)\s*\{/.test(stripped)) return true;
  return false;
}

/**
 * Extract only the local paragraph lines around `targetLine` so dollar parity
 * checks run in O(paragraph) instead of splitting the entire document.
 * @param {(lineIdx: number) => string} getLineText
 * @param {number} lineCount
 * @param {number} targetLine
 * @returns {{ lines: string[], localLine: number }}
 */
function extractLocalParagraphLines(getLineText, lineCount, targetLine) {
  let start = targetLine;
  while (start > 0 && !isParagraphBoundary(getLineText(start - 1))) {
    start--;
  }
  let end = targetLine;
  while (end < lineCount - 1 && !isParagraphBoundary(getLineText(end + 1))) {
    end++;
  }
  const lines = [];
  for (let i = start; i <= end; i++) {
    lines.push(getLineText(i));
  }
  return { lines, localLine: targetLine - start };
}

/**
 * Collect comment-stripped paragraph text strictly before and strictly after
 * `(lineIdx, col)` without crossing blank lines or `\begin{...}`/`\end{...}` lines.
 * @param {string[]} lines
 * @param {number} lineIdx
 * @param {number} col
 * @returns {{ before: string, after: string }}
 */
function getParagraphText(lines, lineIdx, col) {
  let start = lineIdx;
  while (start > 0 && !isParagraphBoundary(lines[start - 1])) {
    start--;
  }
  let end = lineIdx;
  while (end < lines.length - 1 && !isParagraphBoundary(lines[end + 1])) {
    end++;
  }

  const curLine = lines[lineIdx] || '';
  const curBefore = stripLineComment(curLine.slice(0, col));
  const curAfter = isPositionInComment(curLine, col) ? '' : stripLineComment(curLine).slice(col);

  const beforeParts = [];
  for (let i = start; i < lineIdx; i++) {
    beforeParts.push(stripLineComment(lines[i]));
  }
  beforeParts.push(curBefore);

  const afterParts = [curAfter];
  for (let i = lineIdx + 1; i <= end; i++) {
    afterParts.push(stripLineComment(lines[i]));
  }

  return {
    before: beforeParts.join('\n'),
    after: afterParts.join('\n'),
  };
}

/**
 * Count unescaped `$` and `$$` delimiters in `text` (skipping `\\` and `\$`).
 * @param {string} text
 * @returns {{ singleCount: number, doubleCount: number }}
 */
function countUnescapedDollars(text) {
  let singleCount = 0;
  let doubleCount = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '$') {
      if (text[i + 1] === '$') {
        doubleCount++;
        i += 2;
      } else {
        singleCount++;
        i += 1;
      }
      continue;
    }
    i++;
  }
  return { singleCount, doubleCount };
}

/**
 * Decide how `onDidChangeTextDocument` should react to a `$` keystroke or Backspace.
 *
 * Actions returned:
 *  - `{ action: 'keep-autoclose', trackCol }`
 *  - `{ action: 'collapse-to-single', deleteStart, deleteEnd, cursorCol }`
 *  - `{ action: 'upgrade-to-display', insertCol }`
 *  - `{ action: 'insert-dollar', insertCol, cursorCol }`
 *  - `{ action: 'symmetric-backspace', deleteStart, deleteEnd, cursorCol }`
 *  - `{ action: 'noop' }`
 */
function decideDollarEdit({ linesAfter, line, col, rangeLength, changeText, lastAutoClosedSingle }) {
  const lineText = linesAfter[line] || '';

  // Case A: Native VS Code single `$` auto-close inserted `$$` atomically
  if (rangeLength === 0 && changeText === '$$') {
    const linesBefore = linesAfter.slice();
    linesBefore[line] = lineText.slice(0, col) + lineText.slice(col + 2);

    if (isPositionInComment(linesBefore[line], col)) {
      return { action: 'collapse-to-single', deleteStart: col + 1, deleteEnd: col + 2, cursorCol: col + 1 };
    }

    const { before, after } = getParagraphText(linesBefore, line, col);
    const b = countUnescapedDollars(before);
    const a = countUnescapedDollars(after);
    const totalSingles = b.singleCount + a.singleCount;
    const totalDoubles = b.doubleCount + a.doubleCount;

    if (totalSingles % 2 === 1 || totalDoubles % 2 === 1) {
      return { action: 'collapse-to-single', deleteStart: col + 1, deleteEnd: col + 2, cursorCol: col + 1 };
    }
    return { action: 'keep-autoclose', trackCol: col + 1 };
  }

  // Case B: Single `$` overtype (`rangeLength === 1 && changeText === '$'`)
  if (rangeLength === 1 && changeText === '$') {
    // 1. Intentional `$|$` + `$` -> `$$|$$` upgrade
    if (
      lastAutoClosedSingle &&
      lastAutoClosedSingle.line === line &&
      lastAutoClosedSingle.col === col &&
      col >= 1 &&
      lineText.slice(col - 1, col + 1) === '$$'
    ) {
      return { action: 'upgrade-to-display', insertCol: col + 1 };
    }

    // 2. Check if VS Code overtyped a lone unmatched `$` on the right side
    if (!isPositionInComment(lineText, col)) {
      const { before, after } = getParagraphText(linesAfter, line, col);
      const b = countUnescapedDollars(before);
      const a = countUnescapedDollars(after);
      const totalSingles = b.singleCount + a.singleCount;
      const totalDoubles = b.doubleCount + a.doubleCount;
      const afterStartsWithSingleDollar = after[0] === '$' && after[1] !== '$';
      const afterStartsWithDoubleDollar = after[0] === '$' && after[1] === '$';

      if (afterStartsWithSingleDollar && totalSingles % 2 === 1) {
        // e.g. `|$x$$` -> `$$|x$$`, whereas `|$` at EOL -> `$|$`
        const cursorCol = after.length > 1 && !/^\s/.test(after[1]) ? col + 2 : col + 1;
        return { action: 'insert-dollar', insertCol: col, cursorCol };
      }
      // Half-display on right: `$$x|$` + `$` overtypes nothing usually,
      // but `|$$` when `totalDoubles` is odd should let user add missing `$`? No,
      // overtyping `$$` happens char-by-char; leave balanced/display overtype untouched.
      if (afterStartsWithDoubleDollar && totalSingles % 2 === 1 && b.singleCount === 0) {
        return { action: 'noop' };
      }
      void totalDoubles;
    }

    return { action: 'noop' };
  }

  // Case C: Smart Backspace at `$$|$$` -> `$|$`
  if (rangeLength === 1 && changeText === '') {
    if (
      col >= 1 &&
      lineText.charAt(col - 1) === '$' &&
      lineText.slice(col, col + 2) === '$$' &&
      (col < 2 || lineText.charAt(col - 2) !== '\\')
    ) {
      return { action: 'symmetric-backspace', deleteStart: col, deleteEnd: col + 1, cursorCol: col };
    }
  }

  return { action: 'noop' };
}

module.exports = {
  isPositionInComment,
  stripLineComment,
  getParagraphText,
  extractLocalParagraphLines,
  countUnescapedDollars,
  decideDollarEdit,
};
