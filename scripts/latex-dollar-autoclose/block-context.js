/* ==========================================================================
   block-context.js — Enclosing LaTeX Block & List Context Analyzer
   Pure helper module (no VS Code dependency) for inline insertion awareness.
   ========================================================================== */

'use strict';

const LIST_ENVS = new Set([
  'itemize', 'itemize*',
  'enumerate', 'enumerate*',
  'description', 'description*',
]);

const MATH_ENVS = new Set([
  'math', 'displaymath',
  'equation', 'equation*',
  'align', 'align*', 'alignat', 'alignat*',
  'flalign', 'flalign*', 'gather', 'gather*',
  'multline', 'multline*', 'eqnarray', 'eqnarray*',
  'split', 'cases', 'dcases', 'rcases',
  'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix',
]);

/**
 * Strip unescaped `%...` comment tails line-by-line while preserving exact
 * character offsets (replaces comment chars with spaces).
 * @param {string} text
 * @returns {string}
 */
function maskComments(text) {
  const out = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < n) {
      out.push(ch, text[i + 1]);
      i += 2;
      continue;
    }
    if (ch === '%') {
      while (i < n && text[i] !== '\n') {
        out.push(' ');
        i++;
      }
      continue;
    }
    out.push(ch);
    i++;
  }
  return out.join('');
}

/**
 * Parse open enclosing `\begin{env}` environments up to the end of `textBeforeCursor`.
 * @param {string} textBeforeCursor
 * @returns {Array<{ env: string, offset: number, line: number, indent: string, isList: boolean, isMath: boolean }>}
 */
function getEnclosingEnvironments(textBeforeCursor) {
  const masked = maskComments(textBeforeCursor || '');
  const stack = [];
  const tokenRe = /\\(begin|end)\s*\{([^}\r\n]+)\}/g;

  const lineStarts = [0];
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '\n') lineStarts.push(i + 1);
  }
  function lineInfo(offset) {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    const lineStart = lineStarts[lo];
    const mIndent = /^[ \t]*/.exec(textBeforeCursor.slice(lineStart));
    return { line: lo, indent: mIndent ? mIndent[0] : '' };
  }

  let m;
  while ((m = tokenRe.exec(masked)) !== null) {
    const kind = m[1];
    const env = m[2].trim();
    if (kind === 'begin') {
      const info = lineInfo(m.index);
      stack.push({
        env,
        offset: m.index,
        line: info.line,
        indent: info.indent,
        isList: LIST_ENVS.has(env),
        isMath: MATH_ENVS.has(env),
      });
    } else {
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].env === env) {
          stack.splice(k, 1);
          break;
        }
      }
    }
  }
  return stack;
}

/**
 * Inspect the inline insertion context at `offset` in `documentText`.
 * @param {string} documentText
 * @param {number} offset
 */
function getInlineInsertionContext(documentText, offset) {
  const textBefore = documentText.slice(0, Math.max(0, offset));
  const enclosingEnvs = getEnclosingEnvironments(textBefore);
  const innermost = enclosingEnvs.length > 0 ? enclosingEnvs[enclosingEnvs.length - 1] : null;
  const inList = Boolean(innermost && innermost.isList);
  const inMath = enclosingEnvs.some((e) => e.isMath);

  const lastNewline = textBefore.lastIndexOf('\n');
  const currentLineBefore = textBefore.slice(lastNewline + 1);
  const mIndent = /^[ \t]*/.exec(currentLineBefore);
  const lineIndent = mIndent ? mIndent[0] : '';

  let needsItemPrefix = false;
  if (inList && innermost) {
    const maskedBefore = maskComments(textBefore);
    const listBodyStart = maskedBefore.indexOf('}', innermost.offset);
    const listBody = listBodyStart !== -1 ? maskedBefore.slice(listBodyStart + 1) : '';
    const lineTrimmed = currentLineBefore.trim();
    const hasItemInCurrentLine = /\\item\b/.test(currentLineBefore);
    const hasAnyItemBefore = /\\item\b/.test(listBody);
    const lastBlank = /\n[ \t]*\n[ \t]*$/.test(textBefore);
    if (lineTrimmed === '' && (!hasAnyItemBefore || lastBlank || !hasItemInCurrentLine)) {
      needsItemPrefix = true;
    }
  }

  return {
    enclosingEnvs,
    innermostEnv: innermost ? innermost.env : null,
    inList,
    inMath,
    lineIndent,
    needsItemPrefix,
  };
}

module.exports = {
  LIST_ENVS,
  MATH_ENVS,
  maskComments,
  getEnclosingEnvironments,
  getInlineInsertionContext,
};
