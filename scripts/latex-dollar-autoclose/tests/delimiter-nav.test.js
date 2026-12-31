'use strict';

const assert = require('node:assert');
const test = require('node:test');

const {
  getDelimiterRegions,
  computeTabOutOffset,
  computeShiftTabInOffset,
} = require('../delimiter-nav');

const show = (src, off) => src.slice(0, off) + '|' + src.slice(off);

function walkForward(src, start = 0) {
  const states = [show(src, start)];
  let off = start;
  while (true) {
    const next = computeTabOutOffset(src, off);
    if (next === null) break;
    assert.ok(next > off, `Tab must advance strictly forward on "${src}" (${off} -> ${next})`);
    off = next;
    states.push(show(src, off));
  }
  return states;
}

function walkBackward(src, start = src.length) {
  const states = [show(src, start)];
  let off = start;
  while (true) {
    const prev = computeShiftTabInOffset(src, off);
    if (prev === null) break;
    assert.ok(prev < off, `Shift+Tab must step strictly backward on "${src}" (${off} -> ${prev})`);
    off = prev;
    states.push(show(src, off));
  }
  return states;
}

test('3-level nested tight $\\{(x)\\}$ steps linearly forward and backward across all boundaries', () => {
  const src = '$\\{(x)\\}$';
  const expectedForward = [
    '|$\\{(x)\\}$',
    '$|\\{(x)\\}$',
    '$\\{|(x)\\}$',
    '$\\{(|x)\\}$',
    '$\\{(x)|\\}$',
    '$\\{(x)\\}|$',
    '$\\{(x)\\}$|',
  ];
  assert.deepStrictEqual(walkForward(src, 0), expectedForward);
  assert.deepStrictEqual(walkBackward(src, src.length), [...expectedForward].reverse());
});

test('3-level nested space-padded $ \\{ ( x ) \\} $ skips horizontal whitespace cleanly', () => {
  const src = '$ \\{ ( x ) \\} $';
  const expectedForward = [
    '|$ \\{ ( x ) \\} $',
    '$| \\{ ( x ) \\} $',
    '$ \\{| ( x ) \\} $',
    '$ \\{ (| x ) \\} $',
    '$ \\{ ( x )| \\} $',
    '$ \\{ ( x ) \\}| $',
    '$ \\{ ( x ) \\} $|',
  ];
  assert.deepStrictEqual(walkForward(src, 0), expectedForward);
  assert.deepStrictEqual(walkBackward(src, src.length), [...expectedForward].reverse());
});

test('sibling groups $(a)(b)(c)$ and $ (a)(b)(c) $ step through every boundary cleanly', () => {
  const tight = '$(a)(b)(c)$';
  const expectedTight = [
    '|$(a)(b)(c)$',
    '$|(a)(b)(c)$',
    '$(|a)(b)(c)$',
    '$(a)|(b)(c)$',
    '$(a)(|b)(c)$',
    '$(a)(b)|(c)$',
    '$(a)(b)(|c)$',
    '$(a)(b)(c)|$',
    '$(a)(b)(c)$|',
  ];
  assert.deepStrictEqual(walkForward(tight, 0), expectedTight);
  assert.deepStrictEqual(walkBackward(tight, tight.length), [...expectedTight].reverse());

  const spaced = '$ (a)(b)(c) $';
  const expectedSpaced = [
    '|$ (a)(b)(c) $',
    '$| (a)(b)(c) $',
    '$ (|a)(b)(c) $',
    '$ (a)|(b)(c) $',
    '$ (a)(|b)(c) $',
    '$ (a)(b)|(c) $',
    '$ (a)(b)(|c) $',
    '$ (a)(b)(c)| $',
    '$ (a)(b)(c) $|',
  ];
  assert.deepStrictEqual(walkForward(spaced, 0), expectedSpaced);
  assert.deepStrictEqual(walkBackward(spaced, spaced.length), [...expectedSpaced].reverse());
});

test('adjacent braces \\frac{a}{b} and $\\frac{a}{b}$ step linearly across brace and dollar boundaries', () => {
  const bare = '\\frac{a}{b}';
  const expectedBare = [
    '\\frac|{a}{b}',
    '\\frac{|a}{b}',
    '\\frac{a}|{b}',
    '\\frac{a}{|b}',
    '\\frac{a}{b}|',
  ];
  assert.deepStrictEqual(walkForward(bare, bare.indexOf('{')), expectedBare);
  assert.deepStrictEqual(walkBackward(bare, bare.length), [...expectedBare].reverse());

  const math = '$\\frac{a}{b}$';
  const expectedMath = [
    '|$\\frac{a}{b}$',
    '$|\\frac{a}{b}$',
    '$\\frac{|a}{b}$',
    '$\\frac{a}|{b}$',
    '$\\frac{a}{|b}$',
    '$\\frac{a}{b}|$',
    '$\\frac{a}{b}$|',
  ];
  assert.deepStrictEqual(walkForward(math, 0), expectedMath);
  assert.deepStrictEqual(walkBackward(math, math.length), [...expectedMath].reverse());
});

test('exhaustive exact reversibility: Shift+Tab(Tab(s)) === s and Tab(Shift+Tab(s)) === s at every stop', () => {
  const samples = [
    '$ \\{ ( x ) \\} $',
    '$(a)(b)(c)$',
    '\\frac{a}{b}',
    '$\\frac{a}{b}$',
    '$\\norm{(x + 1)}$',
    '\\bigl( x \\bigr)',
    '\\left\\{ (x) \\right\\}',
    '$$x$$',
    '\\(x\\)',
    '\\[x\\]',
    '\\langle x \\rangle',
    '[x]',
  ];

  for (const src of samples) {
    const regions = getDelimiterRegions(src);
    assert.strictEqual(regions.length, 1, `expected 1 contiguous region for "${src}"`);
    const { stops } = regions[0];
    assert.ok(stops.length >= 2, `expected >=2 stops for "${src}"`);

    for (let i = 0; i < stops.length - 1; i++) {
      const s = stops[i];
      const fwd = computeTabOutOffset(src, s);
      assert.strictEqual(fwd, stops[i + 1], `Tab mismatch at stop ${i} of "${src}"`);
      assert.strictEqual(
        computeShiftTabInOffset(src, fwd),
        s,
        `Shift+Tab(Tab(${s})) !== ${s} for "${src}"`
      );
    }

    for (let i = 1; i < stops.length; i++) {
      const s = stops[i];
      const back = computeShiftTabInOffset(src, s);
      assert.strictEqual(back, stops[i - 1], `Shift+Tab mismatch at stop ${i} of "${src}"`);
      assert.strictEqual(
        computeTabOutOffset(src, back),
        s,
        `Tab(Shift+Tab(${s})) !== ${s} for "${src}"`
      );
    }

    assert.strictEqual(computeTabOutOffset(src, stops[stops.length - 1]), null);
    assert.strictEqual(computeShiftTabInOffset(src, stops[0]), null);
  }
});

test('mid-content typing position $\\norm{(x + 1|)}$ steps ), }, then $', () => {
  const src = '$\\norm{(x + 1)}$';
  const start = src.indexOf('1') + 1;
  assert.deepStrictEqual(walkForward(src, start), [
    '$\\norm{(x + 1|)}$',
    '$\\norm{(x + 1)|}$',
    '$\\norm{(x + 1)}|$',
    '$\\norm{(x + 1)}$|',
  ]);
});

test('normal text, leading indentation, and prose separation fall back to null', () => {
  assert.strictEqual(computeTabOutOffset('hello world', 5), null);
  assert.strictEqual(computeShiftTabInOffset('hello world', 5), null);
  assert.strictEqual(computeTabOutOffset('    x', 4), null);
  assert.strictEqual(computeShiftTabInOffset('    (x)', 0), null);
  assert.strictEqual(computeTabOutOffset('$\n    x\n$', 6), null);
  assert.strictEqual(computeShiftTabInOffset('$\n    x\n$', 6), null);
  assert.strictEqual(computeTabOutOffset('{\n  }', 2), null);
  assert.strictEqual(computeTabOutOffset('{\n  }', 4), 5);

  // Two math regions separated by prose must NOT jump across prose.
  const prose = '$a$ and $b$';
  assert.strictEqual(computeTabOutOffset(prose, 3), null);
  assert.strictEqual(computeShiftTabInOffset(prose, 8), null);
  assert.strictEqual(computeTabOutOffset(prose, 5), null);
  assert.strictEqual(computeShiftTabInOffset(prose, 5), null);
});

test('unclosed delimiters, escaped \\$, and comments are safe', () => {
  assert.strictEqual(computeTabOutOffset('$(x', 3), null);
  assert.strictEqual(computeTabOutOffset('Price \\$5 and x', 12), null);
  assert.strictEqual(computeTabOutOffset('% (comment)\nplain', 15), null);
});
