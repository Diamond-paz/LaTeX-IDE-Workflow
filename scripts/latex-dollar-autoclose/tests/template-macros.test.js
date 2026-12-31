'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const TEMPLATES_DIR = path.resolve(__dirname, '..', '..', '..', 'templates');
const SLIDES_TEMPLATES = new Set(['Slides(English).tex', 'Slides(Hebrew).tex']);

test('repository contains exactly 27 templates (25 non-Slides + 2 Slides)', () => {
  const all = fs.readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith('.tex')).sort();
  const slides = all.filter((f) => SLIDES_TEMPLATES.has(f));
  const nonSlides = all.filter((f) => !SLIDES_TEMPLATES.has(f));
  assert.strictEqual(all.length, 27, `expected 27 templates, found ${all.length}`);
  assert.strictEqual(slides.length, 2, `expected 2 Slides templates, found ${slides.length}`);
  assert.strictEqual(nonSlides.length, 25, `expected 25 non-Slides templates, found ${nonSlides.length}`);
});

test('all 25 non-Slide templates define \\term and do not override built-in \\underline', () => {
  const files = fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith('.tex') && !SLIDES_TEMPLATES.has(f))
    .sort();
  assert.strictEqual(files.length, 25, `expected 25 non-Slide templates, got ${files.length}`);
  for (const name of files) {
    const tex = fs.readFileSync(path.join(TEMPLATES_DIR, name), 'utf8');
    assert.match(
      tex,
      /\\(?:newcommand|renewcommand|providecommand)\s*\{\\term\}/,
      `templates/${name} must define \\term{...}`
    );
    assert.doesNotMatch(
      tex,
      /\\(?:renewcommand|newcommand)\s*\{\\underline\}/,
      `templates/${name} should keep built-in LaTeX2e \\underline{...}`
    );
  }
});

test('both Slides templates also define \\term (27/27 coverage)', () => {
  for (const name of [...SLIDES_TEMPLATES].sort()) {
    const tex = fs.readFileSync(path.join(TEMPLATES_DIR, name), 'utf8');
    assert.match(
      tex,
      /\\(?:newcommand|renewcommand|providecommand)\s*\{\\term\}/,
      `templates/${name} must define \\term{...}`
    );
  }
});

test('MiddleEarth template keeps \\gold untouched and defines \\term identically to \\gold', () => {
  const tex = fs.readFileSync(path.join(TEMPLATES_DIR, 'Homework(English)-MiddleEarth.tex'), 'utf8');
  const goldIdx = tex.search(/\\newcommand\{\\gold\}\[1\]/);
  const termIdx = tex.search(/\\newcommand\{\\term\}\[1\]\{\\gold\{#1\}\}/);
  assert.ok(goldIdx !== -1, 'MiddleEarth must keep \\newcommand{\\gold}[1]');
  assert.ok(termIdx !== -1, 'MiddleEarth must define \\newcommand{\\term}[1]{\\gold{#1}}');
  assert.ok(goldIdx < termIdx, '\\gold must be defined before \\term aliases it');
});
