'use strict';

const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const TEMPLATES_DIR = path.join(REPO_ROOT, 'templates');

// Non-reversible SHA-256 digests of personal, institutional, instructor, semester, and legacy terms
// forbidden across the entire repository (no plain or reversible literals stored).
const FORBIDDEN_SHA256 = new Set([
  '07ea56c421c1d401d445538cccc2c65a3bb317f252fb78ea8a72635786175c57',
  '0d3b793aa43e349b805fb3813154e365857bed813f86b337985c6a92c0445e8d',
  '127c836c443eb1805d75987ff09cf74a617faa066470673c83db8ced796faaf5',
  '140f1c8ee882bfcf1181993a98be296a27859e1d46d18a7f05a4ab8eacbd713c',
  '1648be599e7988fa54e7ffc4447fa0d2c13f52a08b05f6631b7bfeb365b594fe',
  '214de48b5de9accfbfc94eab3281f6f69bb23363c2fe6429c4b6d50abb29e20f',
  '21ac56de8e3635c1d7082c40967a7ecf1cf4a36631edaf8a6d595f2e40042332',
  '2466fd99f12c6f807442e5a341b41df6f0ed759e6f201fe55ce8894c8a5a52dc',
  '27dc78e635b86ec9cb9310d053d16c784b85bb591f11b7786bdd7381ccbf9ab5',
  '2b9a2b840c01d14d468bffa0564eabc82223f170e4b32f9a974020c42d72c4fa',
  '2e79367a498bbb7940337239e9ff9525cb264b78f281c84a41028dd2808d7567',
  '2f6f751114055ee0ce3db43b246fb4ae67f92c771b4b152d74a7140520c24e2b',
  '31b83d2277e6829c6284e8a98e3a674847698929504d9712eafca09873f68819',
  '38d73a02ef5f08390347cc6d0d0c4057c9bc29efd9f63864337237530206956e',
  '39acbfe4cec28515e9fd855f98738c28a8423787f688d1ce70af289d87d562e9',
  '3c530c2b16d5ea91251c3878ce3329d3b965437c007e4feee6edd63129ec55b0',
  '3dc917ba41764835f2f7743846909bc390df5e341db55d8e378fc51ba618f7cb',
  '4bd9bf5b2cbd34664616ee5cf330d321b91b3c17e2b492e58224acf68c47a049',
  '4d6ae654f52e08d35745815006a2700a945758b64c31d2d8b2f7d56dd6245dc2',
  '58e0382711f9b8babbb186369e96fc58dee7f011c37ef81e55459b9df7f39a96',
  '5cbd3761bae9cb3f78e96c0443f3001a49bc17279ace3d887b22e0fd41161f52',
  '5d29d21099ebd8e62eab0f566ee230d91bf079a44d34279070e85987fae14e08',
  '6a0f019f9f143ca7fdaac31fbbbeb29e08bca0f78880864fd531937555b610e1',
  '6aacfcbfa85d980993c6e2cc63a59e874d05f3c78720b04f2c492f75eb3c4b91',
  '6dc32f1f6f7ca40f8b89d8307cb759f344aa1e9dfebf8f35c203259ee797aaf7',
  '6f65e81b11e477bd7858e0ddcd36685d490013573c759ff347c55cff854ff2d6',
  '7062f42da7e2807d2fc4101ecee5e3b0d0568b0bfb3ce9b2b33b50e209a2dc07',
  '73ef44a8cc2d0b2e089525198ca8f7448f6f606e91e2127d0a36f7f2c8fda18c',
  '7aa1b9ec3f61efec6f2e4bf669455395a9aa3b9a889e3af8071c75fa3793aaa8',
  '7c43d45eb0a50eb91d4b132b322d9a0dd5acbb5109f7139366093697e00246fd',
  '81824cb7a1b6fb92ebe7a906c485cb0032a908860cd0cc85055e975453f986b7',
  '8a2bac305bb8123da7cd37bc523153ad07b68c8dcc2402378797acaf030f234c',
  '8c1a0e2879d29e661f8902472b6baa0ff9479a39e443d8b53ade6e6b44f72a2c',
  '911330a619d732175a9036a1134832e7c14ffadbe5c578c286b2b2878ed2870c',
  'aa1b936007f63c7ed1f8ed34b16010b39e1c987ef55dc32ba07e82fbecfd14ba',
  'aade9ca3a7804b015ab6a8f9f7cb8bc01248647b7bf2012ac3bec646248e95a4',
  'ba3e0d24d7543510c2ad607142b591394f85fd35af41cfcfeb7fbe19b42c4e06',
  'c7673784267fd4ca61e2efa3cfc7529b188d0d6698eb5cb189470ef74984fa31',
  'd4f9979820b150d72552c379b05cb9a11487a52bf289917daa3c4ad665906dac',
  'd5998afa6feaa47d299d7ab15abd393a560bcbcd497995ee84c865aa86eef89a',
  'dd3e90d582c801be4462c91e3daf2374dec97f6f39a75cf0d644fb8df18289ce',
  'dea808f21a5ed4411383747e8728fbbf78db9fae488e36a5fdbb0f98eadf9a51',
  'e358bfada315bec5bdda8af4694fab8c2119457c0d2fdfc45f7a7735e1f7d90d',
  'e7b2bb466b39795e24fa642e4e9ac14d674159f5ed2097bf8e19b10aba3b5e91',
  'ec4aacd3fefc71d91b2640705ceaff4a736485b95440aedc77fd14efd92cf769',
  'f49915a94e97a4bd1dc1fa5630385a97c9d409d9b7531adf53cbce1c41fd54da',
  'f4d856bb4391f2e114c2229fe619de99f8f91d5d7a243bf4b7477d0dbf410ff2',
  'f5a188910b054fa4f35fb01a1fde873f45cc85505404226048f8fe2bfefb2e47',
  'fa787c05600a4217e44fd00a5d0cc9a373057e975c881c72f7bc7df727bce0af',
  'feb8d2e48df9f3e0b942e40fc534898fbfbbc423918ca883b131ed91f45f10b8',
]);

// Generic math-subject labels scrubbed from templates/ only (allowed in study plans/practice docs).
const TEMPLATE_COURSE_SHA256 = new Set([
  '2b9997163bbcf91e8a63a0e1534a71bdcfc00fd1bb6820b69f74abbe45e3e68c',
  '57d49038d316d14db1c330d6e9302fd35cd062d8b2f1944c62f4d98b764545c0',
]);

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function findForbiddenHits(content, includeTemplateCourseTerms = false) {
  const hits = [];
  const lower = content.toLowerCase();

  // Check single tokens, dot/hyphen-joined tokens, bigrams, and trigrams against SHA-256 set
  const words = lower.match(/[a-z0-9\u0590-\u05FF_״׳.:$]+/gi) || [];
  const norm = (w) => w.replace(/^[.,;:()\[\]{}"'\\/\-]+|[.,;:()\[\]{}"'\\/\-]+$/g, '');
  const seenCandidates = new Set();
  for (let i = 0; i < words.length; i++) {
    const w = norm(words[i]);
    if (w.length >= 3) seenCandidates.add(w);
    for (const sub of w.split(/[\-_.\/\\]+/)) {
      if (sub.length >= 3) seenCandidates.add(sub);
    }
    if (i + 1 < words.length) {
      const w2 = norm(words[i + 1]);
      if (w && w2) seenCandidates.add(`${w} ${w2}`);
      if (i + 2 < words.length) {
        const w3 = norm(words[i + 2]);
        if (w && w2 && w3) seenCandidates.add(`${w} ${w2} ${w3}`);
      }
    }
  }
  for (const cand of seenCandidates) {
    const h = sha256(cand);
    if (FORBIDDEN_SHA256.has(h) || (includeTemplateCourseTerms && TEMPLATE_COURSE_SHA256.has(h))) {
      hits.push(`sha256:${h.slice(0, 10)}`);
    }
  }

  // Structural checks (no private literals embedded)
  if (/Blueprint:/i.test(content)) hits.push('blueprint-header');
  if (/#[A-Za-z_\u0590-\u05FF][\w\u0590-\u05FF.\- ]*\.pdf/i.test(content)) hits.push('hash-pdf-ref');
  if (/\$Task\s+\d+/i.test(content)) hits.push('dollar-task-ref');
  if (/C:[\\/]+Users[\\/]+(?!<user>|Public|Default)[^\\/\s]+[\\/]+/i.test(content)) hits.push('local-user-path');
  if (/\b036\d\.\d{4}\b/.test(content)) hits.push('real-course-code');
  if (/\b0000\.0000\b/.test(content)) hits.push('numeric-course-placeholder');
  if (/תשפ[״"׳']?[א-ת]/.test(content)) hits.push('hebrew-year-code');

  // Check internal workflow tags (ignoring [T1]{fontenc} and `T1` font encoding)
  for (const line of content.split(/\r?\n/)) {
    if (/\bT[123]\b/.test(line) && !/fontenc|font encoding/i.test(line)) {
      hits.push('internal-tag');
      break;
    }
  }

  return [...new Set(hits)];
}

function assertClean(label, content, includeTemplateCourseTerms = false) {
  const hits = findForbiddenHits(content, includeTemplateCourseTerms);
  assert.strictEqual(hits.length, 0, `${label} contains scrubbed metadata: ${hits.join(', ')}`);
}

test('this privacy test stores no reversible encoded blocklist', () => {
  const self = fs.readFileSync(__filename, 'utf8');
  assert.doesNotMatch(self, new RegExp(`FORBIDDEN_B${'64'}`));
  assert.doesNotMatch(self, new RegExp(`Buffer\\.from\\([^)]*'${'base'}${'64'}'`));
});

test('all 29 .tex templates and their filenames are free of private metadata', () => {
  const files = fs.readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith('.tex')).sort();
  assert.strictEqual(files.length, 29, `expected 29 templates, found ${files.length}`);
  for (const name of files) {
    assertClean(`filename:${name}`, name, true);
    assertClean(`templates/${name}`, fs.readFileSync(path.join(TEMPLATES_DIR, name), 'utf8'), true);
  }
});

test('sync-snippets.py and documentation files are free of private metadata', () => {
  const targets = [
    'scripts/sync-snippets.py',
    'README.md',
    'TODO.md',
    'docs/KEYBINDINGS_AND_SNIPPETS.md',
    'docs/index.html',
    'docs/REBUILD_FROM_SCRATCH.md',
    'LATEX_MASTERY_PLAN.md',
    '.agents/skills/create-lesson-from-recording/SKILL.md',
  ];
  for (const rel of targets) {
    const full = path.join(REPO_ROOT, rel);
    assertClean(rel, fs.readFileSync(full, 'utf8'));
  }
});

test('all tracked text files in repository are free of private metadata', (t) => {
  const res = spawnSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (res.error || res.status !== 0) {
    t.skip('git ls-files unavailable');
    return;
  }
  const exts = new Set(['.tex', '.py', '.js', '.json', '.md', '.html', '.yml', '.yaml', '.ps1']);
  const files = res.stdout
    .split(/\r?\n/)
    .filter((rel) => {
      if (!rel || rel.startsWith('docs/screenshots/')) return false;
      if (rel === 'scripts/latex-dollar-autoclose/tests/template-privacy.test.js') return false;
      if (path.basename(rel) === 'package-lock.json') return false;
      return exts.has(path.extname(rel).toLowerCase());
    });
  assert.ok(files.length > 0, 'expected tracked text files');
  for (const rel of files) {
    const full = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(full)) continue;
    assertClean(`tracked:${rel}`, fs.readFileSync(full, 'utf8'));
  }
});

test('all 29 tracked template preview PDFs have clean metadata, XMP, and extracted text', (t) => {
  const hasPdfInfo = !spawnSync('pdfinfo', ['-v'], { stdio: 'ignore' }).error;
  const hasPdfToText = !spawnSync('pdftotext', ['-v'], { stdio: 'ignore' }).error;
  if (!hasPdfInfo || !hasPdfToText) {
    t.skip('pdfinfo/pdftotext not available on PATH');
    return;
  }

  const pdfs = fs.readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith('.pdf')).sort();
  assert.strictEqual(pdfs.length, 29, `expected 29 preview PDFs, found ${pdfs.length}`);
  for (const name of pdfs) {
    assertClean(`filename:${name}`, name, true);
    const full = path.join(TEMPLATES_DIR, name);
    const info = spawnSync('pdfinfo', [full], { encoding: 'utf8' }).stdout || '';
    const txt = spawnSync('pdftotext', [full, '-'], { encoding: 'utf8' }).stdout || '';
    const rev = [...txt].reverse().join('');
    const raw = fs.readFileSync(full).toString('latin1');
    const xmpMatch = raw.match(/<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/);
    const xmp = xmpMatch ? xmpMatch[0] : '';
    assertClean(`pdf-meta:${name}`, info, true);
    if (xmp) assertClean(`pdf-xmp:${name}`, xmp, true);
    assertClean(`pdf-text:${name}`, txt, true);
    assertClean(`pdf-text-rev:${name}`, rev, true);
  }
});
