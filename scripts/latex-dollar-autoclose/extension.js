const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const vscode = require('vscode');
const { startInkServer, saveInkFiles, requestZournalForwardSearch, isPdfReaderOpen } = require('./ink-server');
const { getInlineInsertionContext } = require('./block-context');
const { decideDollarEdit, extractLocalParagraphLines } = require('./dollar-logic');
const { computeTabOutOffset, computeShiftTabInOffset } = require('./delimiter-nav');

// ============================================================================
// Context-Aware Greek Letter Shortcuts (36 total)
// - First 3 letters (4 letters for theta -> thet / Thet; 2 for mu, nu, xi, pi)
// - Capitalized first letter for uppercase LaTeX Greek (Gam -> \Gamma, etc.)
// - Lowercase `phi` -> \varphi (`vphi` -> \phi); `Phi` -> \Phi
// - Outside math mode: inserts `$\lambda$` (auto-wrapped in dollar signs!)
// - Inside math mode ($..$, $$..$$, \(..\), \[..\], align/equation/etc.):
//   inserts plain `\lambda` (no extra dollar signs!)
// ============================================================================
const GREEK_LETTERS = [
  // Lowercase (23 + var variants)
  ['alp',  'alpha',      'α'],
  ['bet',  'beta',       'β'],
  ['gamm', 'gamma',      'γ'],
  ['del',  'delta',      'δ'],
  ['eps',  'varepsilon', 'ε'],
  ['veps', 'epsilon',    'ϵ'],
  ['zet',  'zeta',       'ζ'],
  ['eta',  'eta',        'η'],
  ['thet', 'theta',      'θ'],
  ['iot',  'iota',       'ι'],
  ['kapp', 'kappa',      'κ'],
  ['lam',  'lambda',     'λ'],
  ['mu',   'mu',         'μ'],
  ['nu',   'nu',         'ν'],
  ['xi',   'xi',         'ξ'],
  ['pi',   'pi',         'π'],
  ['rho',  'rho',        'ρ'],
  ['sig',  'sigma',      'σ'],
  ['tau',  'tau',        'τ'],
  ['ups',  'upsilon',    'υ'],
  ['phi',  'varphi',     'φ'],
  ['vphi', 'phi',        'ϕ'],
  ['chi',  'chi',        'χ'],
  ['psi',  'psi',        'ψ'],
  ['ome',  'omega',      'ω'],
  // Uppercase (all 11 valid LaTeX uppercase Greek commands)
  ['Gamm', 'Gamma',      'Γ'],
  ['Del',  'Delta',      'Δ'],
  ['Thet', 'Theta',      'Θ'],
  ['Lam',  'Lambda',     'Λ'],
  ['Xi',   'Xi',         'Ξ'],
  ['Pi',   'Pi',         'Π'],
  ['Sig',  'Sigma',      'Σ'],
  ['Ups',  'Upsilon',    'Υ'],
  ['Phi',  'Phi',        'Φ'],
  ['Psi',  'Psi',        'Ψ'],
  ['Ome',  'Omega',      'Ω'],
];

// Context-Aware Math Accent / Derivative Shortcuts
// - Outside math mode: wraps in $...$ with cursor ($1) inside {}
// - Inside math mode: bare LaTeX with cursor ($1) inside {}
const MATH_WRAPPERS = [
  { prefix: 'dot',    mathSnippet: '\\\\dot{$1}$0',   textSnippet: '\\$\\\\dot{$1}\\$$0',   detailMath: 'ẋ  \\dot{} (math mode)',     detailText: 'ẋ  $\\dot{}$ (auto-wrapped)' },
  { prefix: 'ddot',   mathSnippet: '\\\\ddot{$1}$0',  textSnippet: '\\$\\\\ddot{$1}\\$$0',  detailMath: 'ẍ  \\ddot{} (math mode)',    detailText: 'ẍ  $\\ddot{}$ (auto-wrapped)' },
  { prefix: 'prime',  mathSnippet: '{$1}\'$0',        textSnippet: '\\${$1}\'\\$$0',        detailMath: "x′  {}' (math mode)",        detailText: "x′  ${}'$ (auto-wrapped)" },
  { prefix: 'pprime', mathSnippet: '{$1}\'\'$0',      textSnippet: '\\${$1}\'\'\\$$0',      detailMath: "x″  {}'' (math mode)",       detailText: "x″  ${}''$ (auto-wrapped)" },
  { prefix: 'abs',    mathSnippet: '\\\\abs{$1}$0',   textSnippet: '\\$\\\\abs{$1}\\$$0',   detailMath: '|x|  \\abs{} (math mode)',     detailText: '|x|  $\\abs{}$ (auto-wrapped)' },
  { prefix: 'abss',   mathSnippet: '\\\\abs{$1}_{$2}$0', textSnippet: '\\$\\\\abs{$1}_{$2}\\$$0', detailMath: '|x|_y  \\abs{}_{} (math mode)', detailText: '|x|_y  $\\abs{}_{}$ (auto-wrapped)' },
  { prefix: 'norm',   mathSnippet: '\\\\norm{$1}$0',  textSnippet: '\\$\\\\norm{$1}\\$$0',  detailMath: '‖x‖  \\norm{} (math mode)',   detailText: '‖x‖  $\\norm{}$ (auto-wrapped)' },
  { prefix: 'nnorm',  mathSnippet: '\\\\left|\\\\mkern-2mu\\\\left|\\\\mkern-2mu\\\\left|$1\\\\right|\\\\mkern-2mu\\\\right|\\\\mkern-2mu\\\\right|$0', textSnippet: '\\$\\\\left|\\\\mkern-2mu\\\\left|\\\\mkern-2mu\\\\left|$1\\\\right|\\\\mkern-2mu\\\\right|\\\\mkern-2mu\\\\right|\\$$0', detailMath: '⦀x⦀  |||x||| (math mode)', detailText: '⦀x⦀  $|||x|||$ (auto-wrapped)' },
  { prefix: 'inn',    mathSnippet: '\\\\inner{$1}{$2}$0', textSnippet: '\\$\\\\inner{$1}{$2}\\$$0', detailMath: '⟨u,v⟩  \\inner{}{} (math mode)', detailText: '⟨u,v⟩  $\\inner{}{}$ (auto-wrapped)' },
  { prefix: 'times',  mathSnippet: '\\\\!\\\\cdot\\\\!$0', textSnippet: '\\$\\\\!\\\\cdot\\\\!\\$$0', detailMath: '·  \\!\\cdot\\! (math mode)', detailText: '·  $\\!\\cdot\\!$ (auto-wrapped)' },
  { prefix: 'comp',   mathSnippet: '\\\\!\\\\circ\\\\!$0', textSnippet: '\\$\\\\!\\\\circ\\\\!\\$$0', detailMath: '∘  \\!\\circ\\! (math mode)', detailText: '∘  $\\!\\circ\\!$ (auto-wrapped)' },
  // Differential geometry & dynamic-width accents/operators
  { prefix: 'pard',   mathSnippet: '\\\\frac{\\\\partial $1}{\\\\partial $2}$0', textSnippet: '\\$\\\\frac{\\\\partial $1}{\\\\partial $2}\\$$0', detailMath: '∂/∂  \\frac{\\partial}{\\partial} (math mode)', detailText: '∂/∂  $\\frac{\\partial}{\\partial}$ (auto-wrapped)' },
  { prefix: 'lid',    mathSnippet: '\\\\mathcal{L}_{$1}$0',  textSnippet: '\\$\\\\mathcal{L}_{$1}\\$$0',  detailMath: 'ℒ_X  \\mathcal{L}_{} (math mode)',  detailText: 'ℒ_X  $\\mathcal{L}_{}$ (auto-wrapped)' },
  { prefix: 'nab',    mathSnippet: '\\\\nabla$0',            textSnippet: '\\$\\\\nabla\\$$0',            detailMath: '∇  \\nabla (math mode)',            detailText: '∇  $\\nabla$ (auto-wrapped)' },
  { prefix: 'dcov',   mathSnippet: '\\\\nabla_{$1} $2$0',    textSnippet: '\\$\\\\nabla_{$1} $2\\$$0',    detailMath: '∇_X Y  \\nabla_{}{} (math mode)',   detailText: '∇_X Y  $\\nabla_{}{}$ (auto-wrapped)' },
  { prefix: 'bar',    mathSnippet: '\\\\overline{$1}$0',     textSnippet: '\\$\\\\overline{$1}\\$$0',     detailMath: 'x̄  \\overline{} (math mode)',       detailText: 'x̄  $\\overline{}$ (auto-wrapped)' },
  { prefix: 'tilde',  mathSnippet: '\\\\widetilde{$1}$0',    textSnippet: '\\$\\\\widetilde{$1}\\$$0',    detailMath: 'x̃  \\widetilde{} (math mode)',      detailText: 'x̃  $\\widetilde{}$ (auto-wrapped)' },
  { prefix: 'mfr',    mathSnippet: '\\\\mathfrak{$1}$0',     textSnippet: '\\$\\\\mathfrak{$1}\\$$0',     detailMath: '𝔤  \\mathfrak{} (math mode)',        detailText: '𝔤  $\\mathfrak{}$ (auto-wrapped)' },
  // Blackboard-bold sets & probability operators
  { prefix: 'RR',     mathSnippet: '\\\\mathbb{R}$0',        textSnippet: '\\$\\\\mathbb{R}\\$$0',        detailMath: 'ℝ  \\mathbb{R} (math mode)',         detailText: 'ℝ  $\\mathbb{R}$ (auto-wrapped)' },
  { prefix: 'NN',     mathSnippet: '\\\\mathbb{N}$0',        textSnippet: '\\$\\\\mathbb{N}\\$$0',        detailMath: 'ℕ  \\mathbb{N} (math mode)',         detailText: 'ℕ  $\\mathbb{N}$ (auto-wrapped)' },
  { prefix: 'FF',     mathSnippet: '\\\\mathbb{F}$0',        textSnippet: '\\$\\\\mathbb{F}\\$$0',        detailMath: '𝔽  \\mathbb{F} (math mode)',         detailText: '𝔽  $\\mathbb{F}$ (auto-wrapped)' },
  { prefix: 'PP',     mathSnippet: '\\\\mathbb{P}$0',        textSnippet: '\\$\\\\mathbb{P}\\$$0',        detailMath: 'ℙ  \\mathbb{P} (math mode)',         detailText: 'ℙ  $\\mathbb{P}$ (auto-wrapped)' },
  { prefix: 'EE',     mathSnippet: '\\\\mathbb{E}$0',        textSnippet: '\\$\\\\mathbb{E}\\$$0',        detailMath: '𝔼  \\mathbb{E} (math mode)',         detailText: '𝔼  $\\mathbb{E}$ (auto-wrapped)' },
  // Extrema & integrals
  { prefix: 'min',    mathSnippet: '\\\\min$0',              textSnippet: '\\$\\\\min\\$$0',              detailMath: 'min  \\min (math mode)',             detailText: 'min  $\\min$ (auto-wrapped)' },
  { prefix: 'Min',    mathSnippet: '\\\\min_{${1}} ${2}$0',  textSnippet: '\\$\\\\min_{${1}} ${2}\\$$0',  detailMath: 'min_x  \\min_{} (math mode)',        detailText: 'min_x  $\\min_{}$ (auto-wrapped)' },
  { prefix: 'max',    mathSnippet: '\\\\max$0',              textSnippet: '\\$\\\\max\\$$0',              detailMath: 'max  \\max (math mode)',             detailText: 'max  $\\max$ (auto-wrapped)' },
  { prefix: 'Max',    mathSnippet: '\\\\max_{${1}} ${2}$0',  textSnippet: '\\$\\\\max_{${1}} ${2}\\$$0',  detailMath: 'max_x  \\max_{} (math mode)',        detailText: 'max_x  $\\max_{}$ (auto-wrapped)' },
  { prefix: 'int',    mathSnippet: '\\\\int ${1:f(x)} \\\\, d${2:x}$0',                        textSnippet: '\\$\\\\int ${1:f(x)} \\\\, d${2:x}\\$$0',                        detailMath: '∫  \\int f(x) \\, dx (math mode)',       detailText: '∫  $\\int f(x) \\, dx$ (auto-wrapped)' },
  { prefix: 'Int',    mathSnippet: '\\\\int_{${1:a}}^{${2:b}} ${3:f(x)} \\\\, d${4:x}$0',      textSnippet: '\\$\\\\int_{${1:a}}^{${2:b}} ${3:f(x)} \\\\, d${4:x}\\$$0',      detailMath: '∫_a^b  \\int_a^b f(x) \\, dx (math mode)', detailText: '∫_a^b  $\\int_a^b f(x) \\, dx$ (auto-wrapped)' },
  // Inequalities & order relations
  { prefix: '<=',     mathSnippet: '\\\\leq$0',              textSnippet: '\\$\\\\leq\\$$0',              detailMath: '≤  \\leq (math mode)',               detailText: '≤  $\\leq$ (auto-wrapped)' },
  { prefix: '>=',     mathSnippet: '\\\\geq$0',              textSnippet: '\\$\\\\geq\\$$0',              detailMath: '≥  \\geq (math mode)',               detailText: '≥  $\\geq$ (auto-wrapped)' },
  { prefix: 'prec',   mathSnippet: '\\\\prec$0',             textSnippet: '\\$\\\\prec\\$$0',             detailMath: '≺  \\prec (math mode)',              detailText: '≺  $\\prec$ (auto-wrapped)' },
  { prefix: 'succ',   mathSnippet: '\\\\succ$0',             textSnippet: '\\$\\\\succ\\$$0',             detailMath: '≻  \\succ (math mode)',              detailText: '≻  $\\succ$ (auto-wrapped)' },
  { prefix: 'preceq', mathSnippet: '\\\\preccurlyeq$0',      textSnippet: '\\$\\\\preccurlyeq\\$$0',      detailMath: '≼  \\preccurlyeq (math mode)',      detailText: '≼  $\\preccurlyeq$ (auto-wrapped)' },
  { prefix: 'succeq', mathSnippet: '\\\\succcurlyeq$0',      textSnippet: '\\$\\\\succcurlyeq\\$$0',      detailMath: '≽  \\succcurlyeq (math mode)',      detailText: '≽  $\\succcurlyeq$ (auto-wrapped)' },
  // Sets, membership, embeddings & degree
  { prefix: 'set',    mathSnippet: '\\\\{ $1 \\\\\\}$0',      textSnippet: '\\$\\\\{ $1 \\\\\\}\\$$0',      detailMath: '{…}  \\{ \\} (math mode)',           detailText: '{…}  $\\{ \\}$ (auto-wrapped)' },
  { prefix: 'member', mathSnippet: '\\\\in$0',               textSnippet: '\\$\\\\in\\$$0',               detailMath: '∈  \\in (math mode)',                detailText: '∈  $\\in$ (auto-wrapped)' },
  { prefix: '!member', mathSnippet: '\\\\notin$0',           textSnippet: '\\$\\\\notin\\$$0',           detailMath: '∉  \\notin (math mode)',             detailText: '∉  $\\notin$ (auto-wrapped)' },
  { prefix: 'sub',    mathSnippet: '\\\\subset$0',           textSnippet: '\\$\\\\subset\\$$0',           detailMath: '⊂  \\subset (math mode)',            detailText: '⊂  $\\subset$ (auto-wrapped)' },
  { prefix: 'subeq',  mathSnippet: '\\\\subseteq$0',         textSnippet: '\\$\\\\subseteq\\$$0',         detailMath: '⊆  \\subseteq (math mode)',          detailText: '⊆  $\\subseteq$ (auto-wrapped)' },
  { prefix: 'Emb',    mathSnippet: '\\\\hookrightarrow$0',   textSnippet: '\\$\\\\hookrightarrow\\$$0',   detailMath: '↪  \\hookrightarrow (math mode)',    detailText: '↪  $\\hookrightarrow$ (auto-wrapped)' },
  { prefix: 'deg',    mathSnippet: '\\\\deg_{$1}{$2}$0',     textSnippet: '\\$\\\\deg_{$1}{$2}\\$$0',     detailMath: 'deg_{G}{v}  \\deg_{}{} (math mode)', detailText: 'deg_{G}{v}  $\\deg_{}{}$ (auto-wrapped)' },
  // Set union, intersection & related operators (lowercase = binary, Capitalized = indexed)
  { prefix: 'union',  mathSnippet: '\\\\cup$0',              textSnippet: '\\$\\\\cup\\$$0',              detailMath: '∪  \\cup (math mode)',               detailText: '∪  $\\cup$ (auto-wrapped)' },
  { prefix: 'Union',  mathSnippet: '\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',    textSnippet: '\\$\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',    detailMath: '⋃  \\bigcup_{i∈I} A_i (math mode)',    detailText: '⋃  $\\bigcup_{i∈I} A_i$ (auto-wrapped)' },
  { prefix: 'cup',    mathSnippet: '\\\\cup$0',              textSnippet: '\\$\\\\cup\\$$0',              detailMath: '∪  \\cup (math mode)',               detailText: '∪  $\\cup$ (auto-wrapped)' },
  { prefix: 'Cup',    mathSnippet: '\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',    textSnippet: '\\$\\\\bigcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',    detailMath: '⋃  \\bigcup_{i∈I} A_i (math mode)',    detailText: '⋃  $\\bigcup_{i∈I} A_i$ (auto-wrapped)' },
  { prefix: 'cap',    mathSnippet: '\\\\cap$0',              textSnippet: '\\$\\\\cap\\$$0',              detailMath: '∩  \\cap (math mode)',               detailText: '∩  $\\cap$ (auto-wrapped)' },
  { prefix: 'Cap',    mathSnippet: '\\\\bigcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',    textSnippet: '\\$\\\\bigcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',    detailMath: '⋂  \\bigcap_{i∈I} A_i (math mode)',    detailText: '⋂  $\\bigcap_{i∈I} A_i$ (auto-wrapped)' },
  { prefix: 'sunion', mathSnippet: '\\\\sqcup$0',            textSnippet: '\\$\\\\sqcup\\$$0',            detailMath: '⊔  \\sqcup (math mode)',             detailText: '⊔  $\\sqcup$ (auto-wrapped)' },
  { prefix: 'Sunion', mathSnippet: '\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',  textSnippet: '\\$\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',  detailMath: '⨆  \\bigsqcup_{i∈I} A_i (math mode)',  detailText: '⨆  $\\bigsqcup_{i∈I} A_i$ (auto-wrapped)' },
  { prefix: 'scup',   mathSnippet: '\\\\sqcup$0',            textSnippet: '\\$\\\\sqcup\\$$0',            detailMath: '⊔  \\sqcup (math mode)',             detailText: '⊔  $\\sqcup$ (auto-wrapped)' },
  { prefix: 'Scup',   mathSnippet: '\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',  textSnippet: '\\$\\\\bigsqcup_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',  detailMath: '⨆  \\bigsqcup_{i∈I} A_i (math mode)',  detailText: '⨆  $\\bigsqcup_{i∈I} A_i$ (auto-wrapped)' },
  { prefix: 'scap',   mathSnippet: '\\\\sqcap$0',            textSnippet: '\\$\\\\sqcap\\$$0',            detailMath: '⊓  \\sqcap (math mode)',             detailText: '⊓  $\\sqcap$ (auto-wrapped)' },
  { prefix: 'Scap',   mathSnippet: '\\\\bigsqcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',  textSnippet: '\\$\\\\bigsqcap_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',  detailMath: '⨅  \\bigsqcap_{i∈I} A_i (requires stmaryrd or unicode-math)', detailText: '⨅  $\\bigsqcap_{i∈I} A_i$ (requires stmaryrd or unicode-math)' },
  { prefix: 'punion', mathSnippet: '\\\\uplus$0',            textSnippet: '\\$\\\\uplus\\$$0',            detailMath: '⊎  \\uplus (math mode)',             detailText: '⊎  $\\uplus$ (auto-wrapped)' },
  { prefix: 'Punion', mathSnippet: '\\\\biguplus_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}$0',  textSnippet: '\\$\\\\biguplus_{${1:i} \\\\in ${2:I}} ${3:A}_{$1}\\$$0',  detailMath: '⨄  \\biguplus_{i∈I} A_i (math mode)',  detailText: '⨄  $\\biguplus_{i∈I} A_i$ (auto-wrapped)' },
];

const MATH_ENVS = new Set([
  'math', 'displaymath',
  'equation', 'equation*',
  'align', 'align*', 'alignat', 'alignat*',
  'flalign', 'flalign*', 'gather', 'gather*',
  'multline', 'multline*', 'eqnarray', 'eqnarray*',
  'split', 'cases', 'dcases', 'rcases',
  'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix',
]);

const TEXT_IN_MATH_CMDS = /^\\(?:text|textrm|textbf|textit|textsf|texttt|mbox|textenglish|texthebrew)\s*\{/;

/**
 * Determine whether `offset` in raw LaTeX `text` is inside a math context
 * (and NOT inside a nested `\text{...}` box inside math).
 * Exported for standalone unit testing.
 * @param {string} text
 * @returns {boolean}
 */
function isInMathModeFromText(text) {
  /** @type {Array<{ type: 'inline-dollar'|'display-dollar'|'paren'|'bracket'|'env'|'text', env?: string, braceDepth?: number }>} */
  const stack = [];
  const inMath = () => stack.length > 0 && stack[stack.length - 1].type !== 'text';

  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];

    // 1. Comment: skip until newline
    if (ch === '%') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }

    // 2. Backslash sequences
    if (ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) break;

      // Escaped special char (\\, \$, \%, \{, \}, etc.)
      if (next === '\\' || next === '$' || next === '%' || next === '{' || next === '}') {
        i += 2;
        continue;
      }

      // \( ... \) and \[ ... \]
      if (next === '(') {
        if (!inMath()) stack.push({ type: 'paren' });
        i += 2;
        continue;
      }
      if (next === ')') {
        if (stack.length > 0 && stack[stack.length - 1].type === 'paren') stack.pop();
        i += 2;
        continue;
      }
      if (next === '[') {
        if (!inMath()) stack.push({ type: 'bracket' });
        i += 2;
        continue;
      }
      if (next === ']') {
        if (stack.length > 0 && stack[stack.length - 1].type === 'bracket') stack.pop();
        i += 2;
        continue;
      }

      // \begin{env} / \end{env}
      if (text.startsWith('\\begin{', i)) {
        const close = text.indexOf('}', i + 7);
        if (close !== -1) {
          const env = text.slice(i + 7, close).trim();
          if (MATH_ENVS.has(env)) {
            stack.push({ type: 'env', env });
          }
          i = close + 1;
          continue;
        }
      }
      if (text.startsWith('\\end{', i)) {
        const close = text.indexOf('}', i + 5);
        if (close !== -1) {
          const env = text.slice(i + 5, close).trim();
          if (MATH_ENVS.has(env)) {
            for (let k = stack.length - 1; k >= 0; k--) {
              if (stack[k].type === 'env' && stack[k].env === env) {
                stack.splice(k, 1);
                break;
              }
            }
          }
          i = close + 1;
          continue;
        }
      }

      // \text{...} inside math temporarily switches back to text mode!
      if (inMath()) {
        const mText = TEXT_IN_MATH_CMDS.exec(text.slice(i));
        if (mText) {
          stack.push({ type: 'text', braceDepth: 1 });
          i += mText[0].length;
          continue;
        }
      }

      i += 2;
      continue;
    }

    // 3. Track braces when inside a \text{...} block nested in math
    if (stack.length > 0 && stack[stack.length - 1].type === 'text') {
      if (ch === '{') {
        stack[stack.length - 1].braceDepth++;
        i++;
        continue;
      }
      if (ch === '}') {
        stack[stack.length - 1].braceDepth--;
        if (stack[stack.length - 1].braceDepth <= 0) stack.pop();
        i++;
        continue;
      }
    }

    // 4. Dollar delimiters: $$ vs $
    if (ch === '$') {
      const isDouble = text[i + 1] === '$';
      const top = stack[stack.length - 1];
      if (top && top.type === 'display-dollar') {
        if (isDouble) {
          stack.pop();
          i += 2;
        } else {
          // Single $ inside $$...$$ (incomplete close)
          i += 1;
        }
      } else if (top && top.type === 'inline-dollar') {
        stack.pop();
        i += 1;
      } else {
        if (isDouble) {
          stack.push({ type: 'display-dollar' });
          i += 2;
        } else {
          stack.push({ type: 'inline-dollar' });
          i += 1;
        }
      }
      continue;
    }

    i++;
  }

  return inMath();
}

const COMPLETION_TRIGGER_RE = /(<=|>=|![A-Za-z]+|[A-Za-z]+)$/;

/**
 * Match a context-aware completion trigger at the end of `linePrefix`.
 * Supports alphabetic triggers, `<=`, `>=`, and `!<letters>` (e.g. `!member`).
 * Returns `null` when preceded by `\` (so `\lam` or `\leq` are untouched).
 * @param {string} linePrefix
 * @returns {{ typed: string, startCol: number } | null}
 */
function matchCompletionTrigger(linePrefix) {
  const m = COMPLETION_TRIGGER_RE.exec(linePrefix || '');
  if (!m) return null;
  const typed = m[1];
  const startCol = linePrefix.length - typed.length;
  if (startCol > 0 && linePrefix[startCol - 1] === '\\') {
    return null;
  }
  return { typed, startCol };
}

function activate(context) {
  // --------------------------------------------------------------------------
  // Part 1: Double-dollar $$|$$ auto-close + smart symmetric Backspace
  // --------------------------------------------------------------------------
  /** @type {{ uri: string, line: number, col: number, version: number } | null} */
  let lastAutoClosedSingle = null;
  let internalEdit = false;

  const docDisposable = vscode.workspace.onDidChangeTextDocument(async (event) => {
    if (internalEdit) return;
    const doc = event.document;
    if (doc.languageId !== 'latex') return;
    if (event.contentChanges.length !== 1) {
      lastAutoClosedSingle = null;
      return;
    }

    const change = event.contentChanges[0];
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document !== doc) {
      lastAutoClosedSingle = null;
      return;
    }

    // O(1) hot-path exit: skip full paragraph/document inspection on non-dollar edits
    const isDoubleInsert = change.rangeLength === 0 && change.text === '$$';
    const isSingleOvertype = change.rangeLength === 1 && change.text === '$';
    const isPossibleSymBackspace =
      change.rangeLength === 1 &&
      change.text === '' &&
      change.range.start.character >= 1 &&
      doc.lineAt(change.range.start.line).text.includes('$');
    if (!isDoubleInsert && !isSingleOvertype && !isPossibleSymBackspace) {
      lastAutoClosedSingle = null;
      return;
    }

    const { lines: localLines, localLine } = extractLocalParagraphLines(
      (i) => doc.lineAt(i).text,
      doc.lineCount,
      change.range.start.line
    );
    const matchingLast = lastAutoClosedSingle && lastAutoClosedSingle.uri === doc.uri.toString()
      ? { line: lastAutoClosedSingle.line - (change.range.start.line - localLine), col: lastAutoClosedSingle.col }
      : null;

    const decision = decideDollarEdit({
      linesAfter: localLines,
      line: localLine,
      col: change.range.start.character,
      rangeLength: change.rangeLength,
      changeText: change.text,
      lastAutoClosedSingle: matchingLast,
    });

    if (decision.action === 'keep-autoclose') {
      lastAutoClosedSingle = {
        uri: doc.uri.toString(),
        line: change.range.start.line,
        col: decision.trackCol,
        version: doc.version,
      };
      return;
    }

    if (decision.action === 'collapse-to-single') {
      const targetLine = change.range.start.line;
      lastAutoClosedSingle = null;
      internalEdit = true;
      try {
        await editor.edit(
          (eb) => eb.delete(new vscode.Range(targetLine, decision.deleteStart, targetLine, decision.deleteEnd)),
          { undoStopBefore: false, undoStopAfter: true }
        );
        const pos = new vscode.Position(targetLine, decision.cursorCol);
        editor.selection = new vscode.Selection(pos, pos);
      } finally {
        internalEdit = false;
      }
      return;
    }

    if (decision.action === 'upgrade-to-display') {
      const targetLine = change.range.start.line;
      lastAutoClosedSingle = null;
      internalEdit = true;
      try {
        const insertPos = new vscode.Position(targetLine, decision.insertCol);
        await editor.edit(
          (eb) => eb.insert(insertPos, '$$'),
          { undoStopBefore: false, undoStopAfter: true }
        );
        editor.selection = new vscode.Selection(insertPos, insertPos);
      } finally {
        internalEdit = false;
      }
      return;
    }

    if (decision.action === 'insert-dollar') {
      const targetLine = change.range.start.line;
      lastAutoClosedSingle = null;
      internalEdit = true;
      try {
        const insertPos = new vscode.Position(targetLine, decision.insertCol);
        await editor.edit(
          (eb) => eb.insert(insertPos, '$'),
          { undoStopBefore: false, undoStopAfter: true }
        );
        const cursorPos = new vscode.Position(targetLine, decision.cursorCol);
        editor.selection = new vscode.Selection(cursorPos, cursorPos);
      } finally {
        internalEdit = false;
      }
      return;
    }

    if (decision.action === 'symmetric-backspace') {
      const delLine = change.range.start.line;
      lastAutoClosedSingle = {
        uri: doc.uri.toString(),
        line: delLine,
        col: decision.cursorCol,
        version: doc.version + 1,
      };
      internalEdit = true;
      try {
        await editor.edit(
          (eb) => eb.delete(new vscode.Range(delLine, decision.deleteStart, delLine, decision.deleteEnd)),
          { undoStopBefore: false, undoStopAfter: true }
        );
        const pos = new vscode.Position(delLine, decision.cursorCol);
        editor.selection = new vscode.Selection(pos, pos);
      } finally {
        internalEdit = false;
      }
      return;
    }

    lastAutoClosedSingle = null;
  });

  const selDisposable = vscode.window.onDidChangeTextEditorSelection((e) => {
    if (!lastAutoClosedSingle || internalEdit) return;
    const sel = e.selections[0];
    if (
      !sel ||
      !sel.isEmpty ||
      e.textEditor.document.uri.toString() !== lastAutoClosedSingle.uri ||
      sel.active.line !== lastAutoClosedSingle.line ||
      sel.active.character !== lastAutoClosedSingle.col
    ) {
      lastAutoClosedSingle = null;
    }
  });

  // --------------------------------------------------------------------------
  // Part 2: Context-Aware Greek Letter & Math Wrapper Completion Provider
  // --------------------------------------------------------------------------
  let lastMathCtxKey = '';
  let lastMathCtxVal = false;
  const greekProvider = vscode.languages.registerCompletionItemProvider('latex', {
    provideCompletionItems(document, position) {
      const linePrefix = document.lineAt(position.line).text.slice(0, position.character);
      const hit = matchCompletionTrigger(linePrefix);
      if (!hit) return undefined;

      const { typed, startCol: wordStart } = hit;
      const replaceRange = new vscode.Range(position.line, wordStart, position.line, position.character);
      const ctxKey = `${document.uri.toString()}@${document.version}:${position.line}:${wordStart}`;
      let inMath;
      if (ctxKey === lastMathCtxKey) {
        inMath = lastMathCtxVal;
      } else {
        const textBeforeWord = document.getText(new vscode.Range(0, 0, position.line, wordStart));
        inMath = isInMathModeFromText(textBeforeWord);
        lastMathCtxKey = ctxKey;
        lastMathCtxVal = inMath;
      }

      const isSymbolic = typed.startsWith('<') || typed.startsWith('>') || typed.startsWith('!');
      const candidateWrappers = isSymbolic
        ? MATH_WRAPPERS.filter((w) => w.prefix.startsWith(typed[0]))
        : MATH_WRAPPERS;
      const wrapperItems = candidateWrappers.map((w) => {
        const item = new vscode.CompletionItem(w.prefix, vscode.CompletionItemKind.Snippet);
        item.range = replaceRange;
        item.filterText = w.prefix;
        item.sortText = `0_math_${w.prefix}`;
        if (w.prefix === typed) item.preselect = true;
        item.insertText = new vscode.SnippetString(inMath ? w.mathSnippet : w.textSnippet);
        item.detail = inMath ? w.detailMath : w.detailText;
        return item;
      });

      if (isSymbolic) {
        return wrapperItems;
      }

      const greekItems = GREEK_LETTERS.map(([prefix, cmd, glyph]) => {
        const item = new vscode.CompletionItem(prefix, vscode.CompletionItemKind.Snippet);
        item.range = replaceRange;
        item.filterText = prefix;
        item.sortText = `0_greek_${prefix}`;
        if (prefix === typed) item.preselect = true;
        if (inMath) {
          item.insertText = new vscode.SnippetString(`\\\\${cmd}$0`);
          item.detail = `${glyph}  \\${cmd} (math mode)`;
        } else {
          item.insertText = new vscode.SnippetString(`\\$\\\\${cmd}\\$$0`);
          item.detail = `${glyph}  $\\${cmd}$ (auto-wrapped)`;
        }
        return item;
      });

      return greekItems.concat(wrapperItems);
    },
  }, '=', '!');

  // --------------------------------------------------------------------------
  // Part 3: Full Screen (Hide Windows Taskbar) + Compact Mode Sync
  // --------------------------------------------------------------------------
  let floatingFullScreen = false;
  function setFloatingFullScreen(on) {
    floatingFullScreen = on;
    vscode.commands.executeCommand('setContext', 'paz-local.floatingFullScreen', on);
  }
  // The window may have been closed while it was in full screen
  const groupsClosed = vscode.window.tabGroups.onDidChangeTabGroups((e) => {
    if (e.closed.length && floatingFullScreen) setFloatingFullScreen(false);
  });

  const enterFsCompact = vscode.commands.registerCommand('paz-local.enterFullScreenCompact', async () => {
    try {
      await vscode.commands.executeCommand('workbench.action.enableCompactAuxiliaryWindow');
    } catch (_) { /* ignore on older builds */ }
    await vscode.commands.executeCommand('workbench.action.toggleFullScreen');
    setFloatingFullScreen(!floatingFullScreen); // If it was on, this has turned it off
  });

  const exitFsCompact = vscode.commands.registerCommand('paz-local.exitFullScreenCompact', async () => {
    setFloatingFullScreen(false);
    try {
      await vscode.commands.executeCommand('workbench.action.disableCompactAuxiliaryWindow');
    } catch (_) { /* ignore on older builds */ }
    await vscode.commands.executeCommand('workbench.action.toggleFullScreen');
  });

  // Esc in full screen, while neither the text nor the reader has the keyboard: the file list, a panel, or nothing at all, as
  // after a part of the window was closed. The conditions in package.json leave out everything that needs Esc itself.
  // LaTeX Workshop reports each key that the reader gets to the editor as well. The reader decides about Esc on its own, so
  // it announces that key, and the copy that follows is ignored.
  let readerHasEsc = 0;
  let leftAt = 0;
  let firstEscAt = 0;
  const escIsForReader = vscode.commands.registerCommand('paz-local.escIsForReader', () => { readerHasEsc = Date.now(); });
  const leaveFullScreen = vscode.commands.registerCommand('paz-local.leaveFullScreen', (how) => {
    const now = Date.now();
    const copy = now - readerHasEsc < 1000;
    readerHasEsc = 0;
    // A key that is held comes again before the window has changed, and would turn full screen on
    if (copy || now - leftAt < 800) return undefined;
    // In a chat, Esc stops the answer. So it has to be pressed twice there.
    if (how === 'twice' && now - firstEscAt > 700) {
      firstEscAt = now;
      return undefined;
    }
    leftAt = now;
    return vscode.commands.executeCommand(how === 'floating' ? 'paz-local.exitFullScreenCompact' : 'workbench.action.toggleFullScreen');
  });
  context.subscriptions.push(groupsClosed, escIsForReader, leaveFullScreen);

  // --------------------------------------------------------------------------
  // Part 3b: LaTeX Inline Chat (Ctrl+I) with Auto-Attached Strict Rules
  // VS Code's Inline Chat V2 (InlineChat2Intent) does NOT load *.instructions.md
  // files automatically; it ONLY injects files explicitly attached via `attachments`.
  // --------------------------------------------------------------------------
  const latexInlineChat = vscode.commands.registerCommand('paz-local.latexInlineChat', async () => {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const candidates = [
      path.join(appData, 'Code', 'User', 'prompts', 'latex-dictation.instructions.md'),
      path.join(context.extensionPath, 'latex-dictation.instructions.md'),
    ];
    const instPath = candidates.find((p) => fs.existsSync(p));
    if (instPath) {
      await vscode.commands.executeCommand('inlineChat.start', {
        attachments: [vscode.Uri.file(instPath)],
      });
    } else {
      await vscode.commands.executeCommand('inlineChat.start');
    }
  });

  // --------------------------------------------------------------------------
  // Part 3c: Dedicated File Template Picker (Ctrl+Alt+N / Ctrl+Alt+H)
  // Cleanly separated from in-document snippets (User/snippets/latex.json).
  // --------------------------------------------------------------------------
  const loadTemplatesCatalog = () => {
    const extCatalog = path.join(context.extensionPath, 'templates-catalog.json');
    if (fs.existsSync(extCatalog)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(extCatalog, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (_) { /* fall back to repo templates */ }
    }
    try {
      const repoPtr = path.join(context.extensionPath, 'repo-root.txt');
      if (!fs.existsSync(repoPtr)) return [];
      const repoRoot = fs.readFileSync(repoPtr, 'utf8').trim();
      const tplDir = path.join(repoRoot, 'templates');
      if (!fs.existsSync(tplDir)) return [];
      let localUser = {};
      const localCfg = path.join(repoRoot, 'config', 'user.local.json');
      if (fs.existsSync(localCfg)) {
        try { localUser = JSON.parse(fs.readFileSync(localCfg, 'utf8')); } catch (_) { /* ignore */ }
      }
      const categoryOf = (n) => {
        if (n.startsWith('Homework(')) return 'Homework';
        if (n.startsWith('LectureNotes(')) return 'Lecture Notes';
        if (n.startsWith('Slides(')) return 'Slides';
        if (n.startsWith('Exam(')) return 'Exams';
        if (n.startsWith('Summary(')) return 'Summaries';
        if (n.startsWith('FormulaSheet(')) return 'Formula Sheets';
        return 'Other';
      };
      return fs.readdirSync(tplDir)
        .filter((f) => f.endsWith('.tex'))
        .sort()
        .map((f) => {
          const name = f.slice(0, -4);
          let content = fs.readFileSync(path.join(tplDir, f), 'utf8');
          if (localUser.authorEn) content = content.split('Your Name').join(localUser.authorEn);
          if (localUser.authorHe) content = content.split('השם שלך').join(localUser.authorHe);
          if (localUser.email) content = content.split('your.email@university.edu').join(localUser.email);
          return { name, category: categoryOf(name), description: '', content };
        });
    } catch (_) {
      return [];
    }
  };

  const pickTemplate = async (placeHolder) => {
    const catalog = loadTemplatesCatalog();
    if (!catalog.length) {
      vscode.window.showWarningMessage('No LaTeX templates found. Re-run scripts/sync-snippets.py.');
      return undefined;
    }
    const items = [];
    let lastCat = null;
    for (const tpl of catalog) {
      const cat = tpl.category || 'Templates';
      if (cat !== lastCat) {
        items.push({ label: cat, kind: vscode.QuickPickItemKind.Separator });
        lastCat = cat;
      }
      items.push({
        label: tpl.name,
        description: tpl.description || '',
        content: tpl.content,
      });
    }
    return vscode.window.showQuickPick(items, {
      placeHolder,
      matchOnDescription: true,
    });
  };

  const newFromTemplate = vscode.commands.registerCommand('paz-local.newFromTemplate', async () => {
    const picked = await pickTemplate('Create new LaTeX file from template...');
    if (!picked || typeof picked.content !== 'string') return;
    const doc = await vscode.workspace.openTextDocument({ language: 'latex', content: picked.content });
    await vscode.window.showTextDocument(doc, { preview: false });
  });

  const insertTemplate = vscode.commands.registerCommand('paz-local.insertTemplate', async (templateName) => {
    let content;
    if (typeof templateName === 'string' && templateName.trim()) {
      const catalog = loadTemplatesCatalog();
      const found = catalog.find((t) => t.name === templateName.trim());
      if (!found) {
        vscode.window.showWarningMessage(`LaTeX template not found: ${templateName}`);
        return;
      }
      content = found.content;
    } else {
      const picked = await pickTemplate('Insert LaTeX file template...');
      if (!picked || typeof picked.content !== 'string') return;
      content = picked.content;
    }
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      const doc = await vscode.workspace.openTextDocument({ language: 'latex', content });
      await vscode.window.showTextDocument(doc, { preview: false });
      return;
    }
    await editor.edit((eb) => {
      eb.replace(editor.selection, content);
    });
  });

  // --------------------------------------------------------------------------
  // Part 3d: Tab-Out / Shift+Tab-In Delimiter & Math Mode Stepping
  // --------------------------------------------------------------------------
  const tabOutDelimiter = vscode.commands.registerCommand('paz-local.tabOutDelimiter', async () => {
    const editor = vscode.window.activeTextEditor;
    if (
      !editor ||
      editor.document.languageId !== 'latex' ||
      editor.selections.length !== 1 ||
      !editor.selection.isEmpty
    ) {
      await vscode.commands.executeCommand('tab');
      return;
    }
    const doc = editor.document;
    const offset = doc.offsetAt(editor.selection.active);
    const nextOffset = computeTabOutOffset(doc.getText(), offset);
    if (nextOffset === null) {
      await vscode.commands.executeCommand('tab');
      return;
    }
    const pos = doc.positionAt(nextOffset);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos));
  });

  const shiftTabInDelimiter = vscode.commands.registerCommand('paz-local.shiftTabInDelimiter', async () => {
    const editor = vscode.window.activeTextEditor;
    if (
      !editor ||
      editor.document.languageId !== 'latex' ||
      editor.selections.length !== 1 ||
      !editor.selection.isEmpty
    ) {
      await vscode.commands.executeCommand('outdent');
      return;
    }
    const doc = editor.document;
    const offset = doc.offsetAt(editor.selection.active);
    const nextOffset = computeShiftTabInOffset(doc.getText(), offset);
    if (nextOffset === null) {
      await vscode.commands.executeCommand('outdent');
      return;
    }
    const pos = doc.positionAt(nextOffset);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos));
  });

  // --------------------------------------------------------------------------
  // Part 4: Loopback WebSocket Ink Bridge (Wacom / Stylus PDF Annotations,
  //         Unsaved Close Prompt & Dropped-PDF Tab Opener)
  // --------------------------------------------------------------------------
  let removeJumpOutline = () => {};
  /**
   * Outlines a line after a jump from Zournal++, like LaTeX Workshop after one from its reader. That outline goes away after
   * half a second. Here the user still has to look over from the other window, so it stays until this one has the focus.
   */
  function outlineJumpTarget(editor, line) {
    removeJumpOutline();
    const outline = vscode.window.createTextEditorDecorationType({
      borderWidth: '1px',
      borderStyle: 'solid',
      light: { borderColor: 'red' },
      dark: { borderColor: 'white' },
    });
    editor.setDecorations(outline, [new vscode.Range(line, 0, line, 65535)]);
    let timer;
    const remove = () => {
      clearTimeout(timer);
      focusChange.dispose();
      outline.dispose();
      if (removeJumpOutline === remove) removeJumpOutline = () => {};
    };
    const removeIn = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(remove, ms);
    };
    const focusChange = vscode.window.onDidChangeWindowState((state) => {
      if (state.focused) removeIn(800);
    });
    removeIn(vscode.window.state.focused ? 800 : 2500);
    removeJumpOutline = remove;
  }

  /** Where a source file is shown: in the tab it already has, else next to the text, so that it does not cover the PDF */
  function findTextColumn(uri) {
    const tabs = vscode.window.tabGroups.all
      .flatMap((group) => group.tabs)
      .filter((tab) => tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === uri.toString());
    const tab = tabs.find((t) => t.isActive) || tabs[0];
    if (tab) return tab.group.viewColumn;
    const text = vscode.window.visibleTextEditors.find((editor) => editor.viewColumn !== undefined);
    return text ? text.viewColumn : vscode.ViewColumn.Active;
  }

  const inkBridge = startInkServer(undefined, {
    getWorkspaceDirs() {
      return (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
    },
    async findWorkspacePdf(name, expectedSize) {
      const matches = await vscode.workspace.findFiles(`**/${name}`, '**/node_modules/**', 8);
      if (!matches || matches.length === 0) return null;
      if (typeof expectedSize === 'number') {
        for (const u of matches) {
          try {
            const st = await vscode.workspace.fs.stat(u);
            if (st.size === expectedSize) return u.fsPath;
          } catch (_) { /* ignore */ }
        }
      }
      return matches[0].fsPath;
    },
    async onOpenPdf(pdfPath) {
      const uri = vscode.Uri.file(pdfPath);
      try {
        await vscode.commands.executeCommand('vscode.openWith', uri, 'latex-workshop-pdf-hook', {
          viewColumn: vscode.ViewColumn.Active,
          preview: false,
        });
      } catch (_) {
        await vscode.commands.executeCommand('vscode.open', uri, {
          viewColumn: vscode.ViewColumn.Active,
          preview: false,
        });
      }
    },
    async onSyncTexGoto(filePath, line, column) {
      try {
        const resolved = path.resolve(filePath);
        if (!fs.existsSync(resolved)) {
          return false;
        }
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(resolved));
        const lineIdx = Math.max(0, Math.min(doc.lineCount - 1, (Number(line) || 1) - 1));
        const colIdx = Math.max(0, Number(column) || 0);
        const pos = new vscode.Position(lineIdx, colIdx);
        const range = new vscode.Range(pos, pos);
        const editor = await vscode.window.showTextDocument(doc, {
          viewColumn: findTextColumn(doc.uri),
          selection: range,
          preview: false,
          preserveFocus: false,
        });
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
        outlineJumpTarget(editor, lineIdx);
        return true;
      } catch (_) {
        return false;
      }
    },
    async onOpenInZournal(pdfPath, page) {
      const exePath = await resolveZournalExecutable(context.extensionPath);
      if (!exePath) {
        vscode.window.showWarningMessage(
          'Zournal++ executable was not found. Run Zournal\\windows-setup\\register-zournalpp.ps1 or set "pazLatex.zournalExecutablePath" in VS Code settings.'
        );
        return false;
      }
      const args = [];
      if (Number.isInteger(page) && page >= 1) {
        args.push(`--page=${page}`);
      }
      args.push(pdfPath);
      const kind = vscode.window.activeColorTheme && vscode.window.activeColorTheme.kind;
      const isDark = kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast;
      try {
        const child = spawn(exePath, args, {
          cwd: path.dirname(exePath),
          // Zournal++ changes to its dark theme when a dark editor opens a file. A reload never does that.
          env: { ...process.env, ZOURNAL_EDITOR_THEME: isDark ? 'dark' : 'light' },
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });

        // Wait for spawn confirmation before closing the VS Code PDF tab
        const spawnedOk = await new Promise((resolve) => {
          let settled = false;
          const finish = (ok) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(ok);
          };
          const timer = setTimeout(() => finish(Boolean(child.pid)), 4000);
          child.once('spawn', () => finish(true));
          child.once('error', () => finish(false));
        });

        if (!spawnedOk) {
          vscode.window.showErrorMessage(`Failed to launch Zournal++: ${exePath}`);
          return false;
        }
        child.unref();

        // Close ONLY the matching PDF editor tab (never .tex files or the IDE window)
        const targetNorm = path.resolve(pdfPath).toLowerCase();
        const targetBase = path.basename(pdfPath).toLowerCase();
        const tabsToClose = [];
        for (const group of vscode.window.tabGroups.all) {
          for (const tab of group.tabs) {
            const inp = tab.input;
            if (inp && inp.uri && inp.uri.fsPath) {
              if (path.resolve(inp.uri.fsPath).toLowerCase() === targetNorm) {
                tabsToClose.push(tab);
              }
            } else if (inp && typeof inp.viewType === 'string') {
              const vt = inp.viewType.toLowerCase();
              const lbl = String(tab.label || '').toLowerCase();
              if (vt.includes('latex-workshop-pdf') && lbl === targetBase) {
                tabsToClose.push(tab);
              }
            }
          }
        }
        if (tabsToClose.length > 0) {
          try {
            await vscode.window.tabGroups.close(tabsToClose, true);
          } catch (_) { /* ignore if tab was already closed */ }
        }
        return true;
      } catch (err) {
        vscode.window.showErrorMessage(`Failed to launch Zournal++: ${err.message || err}`);
        return false;
      }
    },
    async onUnsavedClose(pdfPath, strokesByPage, viewer) {
      // Silently flush any stroke made within the last 800 ms autosave window on close
      try {
        const res = await saveInkFiles(pdfPath, strokesByPage, true, viewer);
        if (res.exportedFile) {
          vscode.window.setStatusBarMessage(`Autosaved ${res.exportedFile}`, 2500);
        }
      } catch (err) {
        vscode.window.showWarningMessage(
          `The last ink on ${path.basename(pdfPath)} could not be saved (${err.message || err}). Reopen the PDF to get it back and try again.`
        );
        throw err;
      }
    },
  });

  // --------------------------------------------------------------------------
  // Part 4b: Forward SyncTeX (Alt+Enter) in the viewers that are open: LaTeX Workshop PDF Reader, Zournal++ or both
  // --------------------------------------------------------------------------
  context.subscriptions.push(vscode.commands.registerCommand('paz-local.synctexForward', async () => {
    const editor = vscode.window.activeTextEditor;
    // LaTeX Workshop would open its reader for the jump
    const readerOpen = isPdfReaderOpen(vscode);
    if (readerOpen) void vscode.commands.executeCommand('latex-workshop.synctex');
    if (editor && editor.document.uri.scheme === 'file') {
      const { document, selection } = editor;
      // Like LaTeX Workshop: an empty last line belongs to the line above
      const last = document.lineCount - 1;
      const atEmptyEnd = selection.active.line === last && last > 0 && document.lineAt(last).text === '';
      const line = selection.active.line + (atEmptyEnd ? 0 : 1);
      const column = selection.active.character + 1;
      const shown = await requestZournalForwardSearch({ file: document.uri.fsPath, line, column });
      if (!shown && !readerOpen) {
        vscode.window.setStatusBarMessage(
          `No open PDF viewer shows ${path.basename(document.uri.fsPath)}. Ctrl+Alt+V opens the LaTeX Workshop PDF Reader.`,
          5000
        );
      }
    }
  }));

  // --------------------------------------------------------------------------
  // Part 5: Auto-Heal Guard when LaTeX Workshop Auto-Updates to a New Version
  // --------------------------------------------------------------------------
  setTimeout(() => {
    void checkAndAutoHealLatexWorkshop(context.extensionPath);
  }, 1500);

  context.subscriptions.push(docDisposable, selDisposable, greekProvider, enterFsCompact, exitFsCompact, latexInlineChat, newFromTemplate, insertTemplate, tabOutDelimiter, shiftTabInDelimiter, inkBridge);
}

function runCmdAsync(cmd, args, cwd) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, windowsHide: true, timeout: 25000 }, (err) => {
      resolve(!err);
    });
  });
}

function queryRegAppPath(exeName) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['query', `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exeName}`, '/ve'],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const m = stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
        const p = m ? m[1].trim().replace(/^"|"$/g, '') : null;
        resolve(p && fs.existsSync(p) ? p : null);
      }
    );
  });
}

async function resolveZournalExecutable(extPath) {
  // 1. Explicit user setting (zero hardcoded paths)
  const cfgPath = (vscode.workspace.getConfiguration('pazLatex').get('zournalExecutablePath') || '').trim();
  if (cfgPath && fs.existsSync(cfgPath)) return cfgPath;

  // 2. HKCU Windows App Paths registered by windows-setup/register-zournalpp.ps1
  const regExe = await queryRegAppPath('Zournal++.exe');
  if (regExe) return regExe;

  // 3. Sibling Zournal portable build relative to local repo-root.txt
  try {
    const repoPtr = path.join(extPath, 'repo-root.txt');
    if (fs.existsSync(repoPtr)) {
      const repoRoot = fs.readFileSync(repoPtr, 'utf8').trim();
      const parentDir = path.dirname(repoRoot);
      const candidates = [
        path.join(parentDir, 'Zournal', 'build', 'dist', 'bin', 'Zournal++.exe'),
        path.join(parentDir, 'Zournal', 'build', 'dist', 'bin', 'zournal.exe'),
        path.join(parentDir, 'Zournal++', 'build', 'dist', 'bin', 'Zournal++.exe'),
      ];
      for (const c of candidates) {
        if (fs.existsSync(c)) return c;
      }
    }
  } catch (_) { /* ignore */ }

  return null;
}

async function checkAndAutoHealLatexWorkshop(extPath) {
  try {
    const lw = vscode.extensions.getExtension('james-yu.latex-workshop');
    if (!lw || !lw.extensionPath) return;
    const lwPath = lw.extensionPath;
    const lwVer = lw.packageJSON?.version || 'new';

    const vhPath = path.join(lwPath, 'viewer', 'viewer.html');
    const dtPath = path.join(lwPath, 'viewer', 'doq-themes.js');
    const vmPath = path.join(lwPath, 'viewer', 'viewer.mjs');
    const fjPath = path.join(lwPath, 'out', 'src', 'parse', 'find.js');
    const mpPath = path.join(lwPath, 'out', 'src', 'preview', 'math-preview-panel.js');

    const needsHeal =
      !fs.existsSync(dtPath) ||
      (fs.existsSync(vhPath) && !fs.readFileSync(vhPath, 'utf8').includes('doq-themes')) ||
      (fs.existsSync(vmPath) && !fs.readFileSync(vmPath, 'utf8').includes('okular-64-page-cache')) ||
      (fs.existsSync(fjPath) && !fs.readFileSync(fjPath, 'utf8').includes('findDoubleDollarMath')) ||
      (fs.existsSync(mpPath) && !fs.readFileSync(mpPath, 'utf8').includes('compactMathPreviewPanel v2'));

    if (!needsHeal) return;

    const repoPtr = path.join(extPath, 'repo-root.txt');
    if (!fs.existsSync(repoPtr)) return;
    const repoRoot = fs.readFileSync(repoPtr, 'utf8').trim();
    if (!repoRoot || !fs.existsSync(path.join(repoRoot, 'scripts', 'pdf-themes', 'install-pdf-themes.ps1'))) {
      return;
    }

    const ok1 = await runCmdAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(repoRoot, 'scripts', 'pdf-themes', 'install-pdf-themes.ps1')],
      repoRoot
    );
    const ok2 = await runCmdAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(repoRoot, 'scripts', 'latex-dollar-autoclose', 'install-dollar-autoclose.ps1'), '-PatchLangOnly'],
      repoRoot
    );
    const ok3 = await runCmdAsync('python', [path.join(repoRoot, 'scripts', 'patch-math-preview.py')], repoRoot);
    const ok4 = await runCmdAsync('python', [path.join(repoRoot, 'scripts', 'patch-fast-viewer.py')], repoRoot);

    if (ok1 && ok2 && ok3 && ok4) {
      const choice = await vscode.window.showInformationMessage(
        `LaTeX Workshop updated to v${lwVer} — PDF themes, 64-page cache, ink & $$ preview were automatically re-applied.`,
        'Reload Window'
      );
      if (choice === 'Reload Window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }
  } catch (_) { /* silent background guard */ }
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  isInMathModeFromText,
  matchCompletionTrigger,
  getInlineInsertionContext,
  GREEK_LETTERS,
  MATH_WRAPPERS,
};
