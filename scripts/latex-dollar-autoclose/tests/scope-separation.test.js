'use strict';

const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SYNC_PY = path.join(REPO_ROOT, 'scripts', 'sync-snippets.py');

test('inline latex.json and Ctrl+Alt+N template catalog are strictly separated', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paz-scope-sep-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const outSnip = path.join(tmpDir, 'inline.json');
  const outCat = path.join(tmpDir, 'catalog.json');

  const pyScript = `
import json, sys, importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location("sync_snippets", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
Path(sys.argv[2]).write_text(json.dumps(mod.build_inline_snippets(), ensure_ascii=False), encoding="utf-8")
Path(sys.argv[3]).write_text(json.dumps(mod.build_template_catalog(), ensure_ascii=False), encoding="utf-8")
`;
  execFileSync('python', ['-c', pyScript, SYNC_PY, outSnip, outCat], { encoding: 'utf8' });

  const inline = JSON.parse(fs.readFileSync(outSnip, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(outCat, 'utf8'));

  const inlineKeys = Object.keys(inline);
  const inlinePrefixes = Object.values(inline).map((v) => v.prefix);
  const templatePrefixes = ['Homework(', 'LectureNotes(', 'Slides(', 'Exam(', 'Summary(', 'FormulaSheet('];

  // Zero file templates inside inline snippets
  for (const [k, v] of Object.entries(inline)) {
    assert.strictEqual(Boolean(v.isFileTemplate), false, `inline snippet ${k} must not have isFileTemplate`);
    for (const tp of templatePrefixes) {
      assert.strictEqual(k.startsWith(tp), false, `file template ${k} leaked into inline snippets`);
    }
  }
  assert.ok(inlineKeys.length >= 12, 'expected inline snippets to be present');

  // All 29 file templates present in catalog, zero inline snippet triggers inside catalog
  assert.strictEqual(catalog.length, 29, `expected 29 templates in catalog, got ${catalog.length}`);
  const catNames = new Set(catalog.map((c) => c.name));
  for (const ip of inlinePrefixes) {
    assert.strictEqual(catNames.has(ip), false, `inline trigger ${ip} leaked into template catalog`);
  }
  assert.ok(catNames.has('LectureNotes(English)-Algorithms'));
  assert.ok(catNames.has('LectureNotes(English)-Handwritten'));
  assert.ok(catNames.has('LectureNotes(Hebrew)-Algorithms'));
  assert.ok(catNames.has('LectureNotes(Hebrew)-FloatingCards'));
  assert.ok(catNames.has('LectureNotes(Hebrew)-Handwritten'));
  assert.ok(catNames.has('Slides(English)'));
  assert.ok(catNames.has('Slides(Hebrew)'));
});
