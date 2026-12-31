'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadLayoutHelpers() {
  const pyPath = path.resolve(__dirname, '..', '..', 'patch-math-preview.py');
  const pySrc = fs.readFileSync(pyPath, 'utf8');
  const m = /(function countLeaves\([\s\S]*?)(?=async function openAndResizeMathPreview)/.exec(pySrc);
  assert.ok(m, 'layout helpers not found in scripts/patch-math-preview.py');
  const jsSrc = m[1].replace(/\{\{/g, '{').replace(/\}\}/g, '}');
  const sandbox = {};
  vm.runInNewContext(`${jsSrc}\nthis.api = { countLeaves, resizeVerticalBranch, computeCompactMathLayoutDiff };`, sandbox);
  return sandbox.api;
}

const { computeCompactMathLayoutDiff } = loadLayoutHelpers();

const closeTo = (actual, expected, tol = 1e-6) => {
  assert.ok(Math.abs(actual - expected) < tol, `expected ${actual} ≈ ${expected}`);
};

test('1-column root flipped to vertical [top, bottom] resizes bottom to 22%', () => {
  const before = { orientation: 0, groups: [{ size: 1200 }] };
  const after = { orientation: 1, groups: [{ size: 420 }, { size: 420 }] };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22), true);
  closeTo(after.groups[0].size, 840 * 0.78);
  closeTo(after.groups[1].size, 840 * 0.22);
});

test('2-column tex (left) + pdf (right) split resizes ONLY left vertical stack', () => {
  const before = { orientation: 0, groups: [{ size: 700 }, { size: 700 }] };
  const after = {
    orientation: 0,
    groups: [
      { size: 700, groups: [{ size: 420 }, { size: 420 }] },
      { size: 700 },
    ],
  };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22), true);
  assert.strictEqual(after.groups[0].size, 700);
  assert.strictEqual(after.groups[1].size, 700);
  closeTo(after.groups[0].groups[0].size, 840 * 0.78);
  closeTo(after.groups[0].groups[1].size, 840 * 0.22);
});

test('2-column pdf (left) + tex (right) split resizes ONLY right vertical stack', () => {
  const before = { orientation: 0, groups: [{ size: 700 }, { size: 700 }] };
  const after = {
    orientation: 0,
    groups: [
      { size: 700 },
      { size: 700, groups: [{ size: 420 }, { size: 420 }] },
    ],
  };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22), true);
  assert.strictEqual(after.groups[0].size, 700);
  assert.strictEqual(after.groups[1].size, 700);
  closeTo(after.groups[1].groups[0].size, 840 * 0.78);
  closeTo(after.groups[1].groups[1].size, 840 * 0.22);
});

test('above split gives top pane 22% and bottom pane 78%', () => {
  const before = { orientation: 0, groups: [{ size: 1200 }] };
  const after = { orientation: 1, groups: [{ size: 420 }, { size: 420 }] };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'above', 0.22), true);
  closeTo(after.groups[0].size, 840 * 0.22);
  closeTo(after.groups[1].size, 840 * 0.78);
});

test('existing vertical stack growing 2 -> 3 panes gives new pane 22% and scales others', () => {
  const before = {
    orientation: 0,
    groups: [
      { size: 700, groups: [{ size: 600 }, { size: 200 }] },
      { size: 700 },
    ],
  };
  const after = {
    orientation: 0,
    groups: [
      { size: 700, groups: [{ size: 400 }, { size: 200 }, { size: 200 }] },
      { size: 700 },
    ],
  };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22), true);
  closeTo(after.groups[0].groups[2].size, 800 * 0.22);
  closeTo(after.groups[0].groups[0].size + after.groups[0].groups[1].size, 800 * 0.78);
  closeTo(after.groups[0].groups[0].size / after.groups[0].groups[1].size, 2.0);
});

test('pre-existing target below group (leaf count unchanged) still resizes bottom pane to 22%', () => {
  const before = {
    orientation: 0,
    groups: [
      { size: 700, groups: [{ size: 420 }, { size: 420 }] },
      { size: 700 },
    ],
  };
  const after = JSON.parse(JSON.stringify(before));
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22, 0), true);
  closeTo(after.groups[0].groups[0].size, 840 * 0.78);
  closeTo(after.groups[0].groups[1].size, 840 * 0.22);
});

test('horizontal-only layout with no vertical branch returns false', () => {
  const before = { orientation: 0, groups: [{ size: 700 }] };
  const after = { orientation: 0, groups: [{ size: 700 }, { size: 700 }] };
  assert.strictEqual(computeCompactMathLayoutDiff(before, after, 'below', 0.22), false);
  assert.strictEqual(after.groups[0].size, 700);
  assert.strictEqual(after.groups[1].size, 700);
});
