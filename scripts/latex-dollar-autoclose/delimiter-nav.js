/* ==========================================================================
   delimiter-nav.js — Tab-Out / Shift+Tab-In Delimiter & Math Mode Stepper
   Pure helper module (no VS Code dependency) for deterministic unit testing.
   ========================================================================== */

'use strict';

const LEFT_RIGHT_CLOSER = {
  '(': ')',
  '[': ']',
  '\\{': '\\}',
  '|': '|',
  '\\|': '\\|',
  '\\langle': '\\rangle',
  '\\lfloor': '\\rfloor',
  '\\lceil': '\\rceil',
  '.': null, // matches any \right<delim>
};

const LEADING_WS_RE = /^[ \t]*$/;
const ASCII_LETTER_RE = /[A-Za-z]/;
const SIZED_OPEN_RE = /^\\(?:big|Big|bigg|Bigg)l?(?![A-Za-z])/;
const SIZED_CLOSE_RE = /^\\(?:big|Big|bigg|Bigg)r?(?![A-Za-z])/;
const SIZED_SIZE_RE = /^\\(big|Big|bigg|Bigg)/;

function readLeftRightDelim(text, pos) {
  if (text.startsWith('\\langle', pos)) return { tok: '\\langle', len: 7 };
  if (text.startsWith('\\rangle', pos)) return { tok: '\\rangle', len: 7 };
  if (text.startsWith('\\lfloor', pos)) return { tok: '\\lfloor', len: 7 };
  if (text.startsWith('\\rfloor', pos)) return { tok: '\\rfloor', len: 7 };
  if (text.startsWith('\\lceil', pos)) return { tok: '\\lceil', len: 6 };
  if (text.startsWith('\\rceil', pos)) return { tok: '\\rceil', len: 6 };
  if (text.startsWith('\\{', pos)) return { tok: '\\{', len: 2 };
  if (text.startsWith('\\}', pos)) return { tok: '\\}', len: 2 };
  if (text.startsWith('\\|', pos)) return { tok: '\\|', len: 2 };
  const ch = text[pos];
  if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === '|' || ch === '.') {
    return { tok: ch, len: 1 };
  }
  return null;
}

/**
 * Scan LaTeX `text` and return all matched delimiter and math-mode pairs.
 * Unmatched delimiters are omitted. Comments (`%...`) and escaped `\\`, `\$`, `\%` are ignored.
 * @param {string} text
 * @returns {Array<{ kind: string, openStart: number, openEnd: number, closeStart: number, closeEnd: number }>}
 */
function findDelimiterPairs(text) {
  const pairs = [];
  const stack = [];
  let i = 0;
  const n = text.length;

  const popMatching = (predicate, closeStart, closeEnd) => {
    for (let k = stack.length - 1; k >= 0; k--) {
      if (predicate(stack[k])) {
        const open = stack[k];
        stack.splice(k); // discard unmatched inner tokens
        pairs.push({
          kind: open.kind,
          openStart: open.start,
          openEnd: open.end,
          closeStart,
          closeEnd,
        });
        return true;
      }
    }
    return false;
  };

  while (i < n) {
    const ch = text[i];

    // Comments
    if (ch === '%') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }

    // Backslash sequences
    if (ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) break;

      if (next === '\\' || next === '$' || next === '%') {
        i += 2;
        continue;
      }
      if (next === '(') {
        stack.push({ kind: 'math-paren', start: i, end: i + 2 });
        i += 2;
        continue;
      }
      if (next === ')') {
        popMatching((t) => t.kind === 'math-paren', i, i + 2);
        i += 2;
        continue;
      }
      if (next === '[') {
        stack.push({ kind: 'math-bracket', start: i, end: i + 2 });
        i += 2;
        continue;
      }
      if (next === ']') {
        popMatching((t) => t.kind === 'math-bracket', i, i + 2);
        i += 2;
        continue;
      }
      if (next === '{') {
        stack.push({ kind: 'escaped-brace', start: i, end: i + 2 });
        i += 2;
        continue;
      }
      if (next === '}') {
        popMatching((t) => t.kind === 'escaped-brace', i, i + 2);
        i += 2;
        continue;
      }
      if (text.startsWith('\\langle', i) && !ASCII_LETTER_RE.test(text[i + 7] || '')) {
        stack.push({ kind: 'angle', start: i, end: i + 7 });
        i += 7;
        continue;
      }
      if (text.startsWith('\\rangle', i) && !ASCII_LETTER_RE.test(text[i + 7] || '')) {
        popMatching((t) => t.kind === 'angle', i, i + 7);
        i += 7;
        continue;
      }
      if (text.startsWith('\\left', i) && !ASCII_LETTER_RE.test(text[i + 5] || '')) {
        let p = i + 5;
        while (p < n && (text[p] === ' ' || text[p] === '\t')) p++;
        const d = readLeftRightDelim(text, p);
        if (d) {
          stack.push({ kind: 'lr', delim: d.tok, start: i, end: p + d.len });
          i = p + d.len;
          continue;
        }
      }
      if (text.startsWith('\\right', i) && !ASCII_LETTER_RE.test(text[i + 6] || '')) {
        let p = i + 6;
        while (p < n && (text[p] === ' ' || text[p] === '\t')) p++;
        const d = readLeftRightDelim(text, p);
        if (d) {
          const matched = popMatching((t) => {
            if (t.kind !== 'lr') return false;
            if (d.tok === '.') return true;
            const expected = LEFT_RIGHT_CLOSER[t.delim];
            return expected === null || expected === d.tok;
          }, i, p + d.len);
          if (matched) {
            i = p + d.len;
            continue;
          }
        }
      }

      // Sized delimiters: \bigl...\bigr, \Bigl...\Bigr, \biggl...\biggr, \Biggl...\Biggr
      if (text.startsWith('\\big', i) || text.startsWith('\\Big', i)) {
        const mClose = SIZED_CLOSE_RE.exec(text.slice(i));
        const mOpen = SIZED_OPEN_RE.exec(text.slice(i));
        const mSize = SIZED_SIZE_RE.exec(text.slice(i));
        if (mSize && (mClose || mOpen)) {
          const sizeName = mSize[1];
          const tok = (mClose && mClose[0]) || mOpen[0];
          let p = i + tok.length;
          while (p < n && (text[p] === ' ' || text[p] === '\t')) p++;
          const d = readLeftRightDelim(text, p);
          if (d) {
            const isCloseSide = tok.endsWith('r') || d.tok === ')' || d.tok === ']' || d.tok === '\\}' || d.tok === '\\rangle' || d.tok === '\\rfloor' || d.tok === '\\rceil';
            const isOpenSide = tok.endsWith('l') || d.tok === '(' || d.tok === '[' || d.tok === '\\{' || d.tok === '\\langle' || d.tok === '\\lfloor' || d.tok === '\\lceil';
            if (isCloseSide && !tok.endsWith('l')) {
              const matched = popMatching((t) => {
                if (t.kind !== 'sized' || t.size !== sizeName) return false;
                const expected = LEFT_RIGHT_CLOSER[t.delim];
                return expected === null || expected === d.tok;
              }, i, p + d.len);
              if (matched) {
                i = p + d.len;
                continue;
              }
            }
            if (isOpenSide) {
              stack.push({ kind: 'sized', size: sizeName, delim: d.tok, start: i, end: p + d.len });
              i = p + d.len;
              continue;
            }
          }
        }
      }

      // Skip normal control word
      if (ASCII_LETTER_RE.test(next)) {
        let j = i + 1;
        while (j < n && ASCII_LETTER_RE.test(text[j])) j++;
        i = j;
        continue;
      }
      i += 2;
      continue;
    }

    // Dollar math delimiters ($$ vs $)
    if (ch === '$') {
      const isDouble = text[i + 1] === '$';
      if (isDouble) {
        const closed = popMatching((t) => t.kind === 'display-dollar', i, i + 2);
        if (!closed) stack.push({ kind: 'display-dollar', start: i, end: i + 2 });
        i += 2;
      } else {
        const closed = popMatching((t) => t.kind === 'inline-dollar', i, i + 1);
        if (!closed) stack.push({ kind: 'inline-dollar', start: i, end: i + 1 });
        i += 1;
      }
      continue;
    }

    // Standard brackets
    if (ch === '(') {
      stack.push({ kind: 'paren', start: i, end: i + 1 });
    } else if (ch === ')') {
      popMatching((t) => t.kind === 'paren', i, i + 1);
    } else if (ch === '{') {
      stack.push({ kind: 'brace', start: i, end: i + 1 });
    } else if (ch === '}') {
      popMatching((t) => t.kind === 'brace', i, i + 1);
    } else if (ch === '[') {
      stack.push({ kind: 'bracket', start: i, end: i + 1 });
    } else if (ch === ']') {
      popMatching((t) => t.kind === 'bracket', i, i + 1);
    }

    i++;
  }

  return pairs;
}

/**
 * Group matched delimiter pairs into contiguous top-level regions (merging only
 * directly touching top-level pairs like `\frac{a}{b}` or `\inner{u}{v}`) and
 * compute strictly increasing canonical delimiter-boundary stops for linear
 * stepping (Option B).
 *
 * For a region with sorted delimiter tokens `T[0], T[1], ..., T[m-1]`, the
 * canonical stops are `[T[0].start, T[0].end, T[1].end, ..., T[m-1].end]`
 * (deduplicated). Optional horizontal whitespace `[ \t]` between adjacent
 * delimiters is skipped cleanly without extra stops, and `Shift+Tab(Tab(s))`
 * is strictly equal to `s` for every canonical stop `s`.
 *
 * @param {string} text
 * @returns {Array<{ start: number, end: number, tokens: Array<{ side: 'open'|'close', start: number, end: number }>, stops: number[] }>}
 */
function getDelimiterRegions(text) {
  const pairs = findDelimiterPairs(text);
  if (pairs.length === 0) return [];

  // Identify top-level pairs (not enclosed by any strictly larger pair).
  const topLevel = pairs
    .filter((p) => !pairs.some(
      (q) => q !== p && q.openStart <= p.openStart && p.closeEnd <= q.closeEnd &&
        (q.openStart < p.openStart || p.closeEnd < q.closeEnd)
    ))
    .sort((a, b) => a.openStart - b.openStart || b.closeEnd - a.closeEnd);

  // Merge directly touching top-level pairs (e.g. `\frac{a}{b}`).
  const spans = [];
  for (const p of topLevel) {
    const prev = spans[spans.length - 1];
    if (prev && p.openStart === prev.end) {
      if (p.closeEnd > prev.end) prev.end = p.closeEnd;
    } else if (!prev || p.openStart > prev.end) {
      spans.push({ start: p.openStart, end: p.closeEnd });
    }
  }

  return spans.map(({ start, end }) => {
    const tokens = [];
    for (const p of pairs) {
      if (p.openStart >= start && p.closeEnd <= end) {
        tokens.push({ side: 'open', start: p.openStart, end: p.openEnd });
        tokens.push({ side: 'close', start: p.closeStart, end: p.closeEnd });
      }
    }
    tokens.sort((a, b) => a.start - b.start || a.end - b.end);

    const stops = [];
    if (tokens.length > 0) {
      stops.push(tokens[0].start);
      for (const tok of tokens) {
        if (tok.end > stops[stops.length - 1]) {
          stops.push(tok.end);
        }
      }
    }

    return { start, end, tokens, stops };
  });
}

function findActiveRegion(regions, offset) {
  for (const region of regions) {
    if (region.start <= offset && offset <= region.end) {
      return region;
    }
  }
  return null;
}

function isOnLineIndentOnly(text, offset, region) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  if (!LEADING_WS_RE.test(text.slice(lineStart, offset))) {
    return false;
  }
  if (region.tokens.some((t) => t.start === offset || t.end === offset)) {
    return false;
  }
  return true;
}

/**
 * Compute target offset for `Tab` stepping linearly forward across the next
 * delimiter boundary inside the active math/delimited region.
 * Returns `null` outside delimited regions or inside pure leading indentation
 * so normal `Tab` indentation is preserved.
 * @param {string} text
 * @param {number} offset
 * @returns {number | null}
 */
function computeTabOutOffset(text, offset) {
  const region = findActiveRegion(getDelimiterRegions(text), offset);
  if (!region || isOnLineIndentOnly(text, offset, region)) return null;

  for (const stop of region.stops) {
    if (stop > offset) return stop;
  }
  return null;
}

/**
 * Compute target offset for `Shift+Tab` stepping linearly backward across the
 * previous delimiter boundary inside the active math/delimited region.
 * Strictly inverts `computeTabOutOffset` on every canonical boundary stop.
 * Returns `null` outside delimited regions or inside pure leading indentation
 * so normal `outdent` is preserved.
 * @param {string} text
 * @param {number} offset
 * @returns {number | null}
 */
function computeShiftTabInOffset(text, offset) {
  const region = findActiveRegion(getDelimiterRegions(text), offset);
  if (!region || isOnLineIndentOnly(text, offset, region)) return null;

  for (let i = region.stops.length - 1; i >= 0; i--) {
    if (region.stops[i] < offset) return region.stops[i];
  }
  return null;
}

module.exports = {
  findDelimiterPairs,
  getDelimiterRegions,
  computeTabOutOffset,
  computeShiftTabInOffset,
};
