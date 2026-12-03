/* ==========================================================================
   doqment-style Live PDF Viewer Theme Switcher + HiDPI Optimization
   for LaTeX Workshop (PDF.js)
   - Preserves ALL PDF colors, gray/parchment box fills, borders & 3D graphs
     via GPU-accelerated SVG <feColorMatrix> affine color mapping (0 ms swap!)
   - Disables PDF.js's destructive monochrome forcePageColors override
   - Crisp 2x+ Retina supersampling via OutputScale.pixelRatio
   - Live-syncs automatically when VS Code / Antigravity IDE toggles Light/Dark
     (Light -> Nord Light, Dark -> Nord Dark) while keeping full manual override
   - 6 Themes: Original White, Nord Light, Firefox Sepia, Nord Dark,
     Darker (Obsidian), Pure B&W Inverted
   - Never alters the saved .pdf file on disk
   ========================================================================== */

const STORAGE_KEY = 'doq-pdf-theme-v2';
const IDE_MODE_KEY = 'doq-pdf-ide-mode-v2';

const THEMES = {
  'original': {
    label: 'Original White',
    bg: null,
    fg: null,
  },
  'nord-light': {
    label: 'Nord Light',
    bg: '#ECEFF4',
    fg: '#3B4252',
  },
  'firefox-sepia': {
    label: 'Firefox Sepia',
    bg: '#F4ECD8',
    fg: '#5B4636',
  },
  'nord-dark': {
    label: 'Nord Dark',
    bg: '#2E3440',
    fg: '#D8DEE9',
  },
  'midnight-dark': {
    label: 'Darker (Obsidian)',
    bg: '#181A1F',
    fg: '#D0D5DF',
  },
  'inverted-bw': {
    label: 'Pure B&W Inverted',
    bg: '#000000',
    fg: '#FFFFFF',
  },
};

let activeTheme = 'nord-light';
let lastKnownIdeMode = null;

function hexToRgb01(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

// Build GPU-accelerated SVG <feColorMatrix> filters that map:
//   paper (1,1,1) -> theme bg, ink (0,0,0) -> theme fg,
// while smoothly preserving ALL intermediate box fills, parchment tints, and colors!
function mountSvgColorFilters() {
  if (document.getElementById('doqSvgFilterDefs') || !document.body) return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.id = 'doqSvgFilterDefs';
  svg.setAttribute('class', 'doq-svg-defs');
  svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(ns, 'defs');

  for (const [id, info] of Object.entries(THEMES)) {
    if (!info.bg || !info.fg) continue;
    const [br, bg, bb] = hexToRgb01(info.bg);
    const [fr, fg, fb] = hexToRgb01(info.fg);
    const sr = (br - fr).toFixed(5);
    const sg = (bg - fg).toFixed(5);
    const sb = (bb - fb).toFixed(5);
    const or = fr.toFixed(5);
    const og = fg.toFixed(5);
    const ob = fb.toFixed(5);

    const filter = document.createElementNS(ns, 'filter');
    filter.id = `doq-filter-${id}`;
    filter.setAttribute('color-interpolation-filters', 'sRGB');

    const matrix = document.createElementNS(ns, 'feColorMatrix');
    matrix.setAttribute('type', 'matrix');
    matrix.setAttribute(
      'values',
      `${sr} 0 0 0 ${or} ` +
      `0 ${sg} 0 0 ${og} ` +
      `0 0 ${sb} 0 ${ob} ` +
      `0 0 0 1 0`
    );

    filter.appendChild(matrix);
    defs.appendChild(filter);
  }

  svg.appendChild(defs);
  document.body.appendChild(svg);
}

function enableHighDpiRendering() {
  const OutputScale = globalThis.pdfjsLib?.OutputScale;
  if (!OutputScale || OutputScale.__doqHiDpiPatched) return;
  try {
    Object.defineProperty(OutputScale, 'pixelRatio', {
      configurable: true,
      get() {
        const dpr = globalThis.devicePixelRatio || 1;
        return Math.min(3, Math.max(2, dpr));
      },
    });
    OutputScale.__doqHiDpiPatched = true;
  } catch (_) { /* ignore */ }
}

function disableDestructivePageColors() {
  // Keep PDF.js rendering in full native color so box fills, parchment, and graphs
  // are never erased; our GPU SVG filter applies the active theme cleanly!
  if (typeof window.PDFViewerApplicationOptions !== 'undefined') {
    window.PDFViewerApplicationOptions.set('forcePageColors', false);
    window.PDFViewerApplicationOptions.set('enableHWA', true);
    window.PDFViewerApplicationOptions.set('minDurationToUpdateCanvas', 100);
  }
  const app = window.PDFViewerApplication;
  if (app?.pdfViewer) {
    app.pdfViewer.pageColors = null;
    for (const pv of (app.pdfViewer._pages || [])) {
      pv.pageColors = null;
    }
  }
}

function applyThemeInstant(themeId, persist = true) {
  if (!THEMES[themeId]) themeId = 'nord-light';
  activeTheme = themeId;
  document.documentElement.setAttribute('data-doq-theme', themeId);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, themeId);
    } catch (_) { /* ignore */ }
  }
  updatePopoverState(themeId);
}

// Fetch live IDE Light/Dark mode from LaTeX Workshop's own local /config.json endpoint
async function fetchLiveIdeMode() {
  try {
    const resp = await fetch('config.json', { cache: 'no-store' });
    if (resp.ok) {
      const cfg = await resp.json();
      if (cfg && (cfg.codeColorTheme === 'light' || cfg.codeColorTheme === 'dark')) {
        return cfg.codeColorTheme;
      }
    }
  } catch (_) { /* ignore */ }
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch (_) { /* ignore */ }
  return 'light';
}

async function syncWithIdeTheme(isInitial = false) {
  const ideMode = await fetchLiveIdeMode();
  const modeDefault = ideMode === 'dark' ? 'nord-dark' : 'nord-light';

  if (isInitial) {
    let savedMode = null;
    let savedTheme = null;
    try {
      savedMode = localStorage.getItem(IDE_MODE_KEY);
      savedTheme = localStorage.getItem(STORAGE_KEY);
    } catch (_) { /* ignore */ }

    lastKnownIdeMode = ideMode;
    try { localStorage.setItem(IDE_MODE_KEY, ideMode); } catch (_) { /* ignore */ }

    if (savedMode === ideMode && savedTheme && THEMES[savedTheme]) {
      applyThemeInstant(savedTheme, false);
    } else {
      applyThemeInstant(modeDefault, true);
    }
    return;
  }

  // Live toggle detected! IDE switched Light <-> Dark -> follow automatically
  if (lastKnownIdeMode !== null && ideMode !== lastKnownIdeMode) {
    lastKnownIdeMode = ideMode;
    try { localStorage.setItem(IDE_MODE_KEY, ideMode); } catch (_) { /* ignore */ }
    applyThemeInstant(modeDefault, true);
  }
}

function createSvgIcon(paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  for (const d of paths) {
    const el = document.createElementNS(ns, d.tag || 'path');
    for (const [k, v] of Object.entries(d)) {
      if (k !== 'tag') el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }
  return svg;
}

function updatePopoverState(themeId, hoverLabel = null) {
  const popover = document.getElementById('doqThemePopover');
  if (!popover) return;
  popover.querySelectorAll('.doq-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === themeId);
    btn.setAttribute('aria-pressed', String(btn.dataset.theme === themeId));
  });
  const label = popover.querySelector('.doq-theme-label');
  if (label) {
    label.textContent = hoverLabel || (THEMES[themeId]?.label ?? '');
  }
}

function mountToolbarUI() {
  mountSvgColorFilters();
  if (document.getElementById('doqThemeContainer')) return;
  const toolbarRight = document.getElementById('toolbarViewerRight');
  if (!toolbarRight) return;

  const container = document.createElement('div');
  container.id = 'doqThemeContainer';
  container.className = 'toolbarButtonWithContainer';

  const button = document.createElement('button');
  button.id = 'doqThemeButton';
  button.type = 'button';
  button.title = 'PDF Reading Theme';
  button.setAttribute('aria-label', 'PDF Reading Theme');
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.appendChild(createSvgIcon([
    { tag: 'rect', x: '3', y: '2.5', width: '14', height: '15', rx: '2' },
    { tag: 'line', x1: '6.5', y1: '6.5', x2: '13.5', y2: '6.5' },
    { tag: 'line', x1: '6.5', y1: '10', x2: '13.5', y2: '10' },
    { tag: 'line', x1: '6.5', y1: '13.5', x2: '10.5', y2: '13.5' },
  ]));

  const popover = document.createElement('div');
  popover.id = 'doqThemePopover';
  popover.hidden = true;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'PDF Reading Theme');

  const swatchRow = document.createElement('div');
  swatchRow.className = 'doq-swatches';

  for (const [id, info] of Object.entries(THEMES)) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'doq-swatch';
    swatch.dataset.theme = id;
    swatch.title = info.label;
    swatch.setAttribute('aria-label', info.label);
    swatch.appendChild(createSvgIcon([
      { tag: 'polyline', points: '4.5 10.5 8.5 14.5 15.5 6.5' },
    ]));
    swatch.addEventListener('mouseenter', () => {
      updatePopoverState(activeTheme, info.label);
    });
    swatch.addEventListener('mouseleave', () => {
      updatePopoverState(activeTheme);
    });
    swatch.addEventListener('click', (e) => {
      e.stopPropagation();
      applyThemeInstant(id, true);
    });
    swatchRow.appendChild(swatch);
  }

  const label = document.createElement('div');
  label.className = 'doq-theme-label';

  popover.appendChild(swatchRow);
  popover.appendChild(label);
  container.appendChild(button);
  container.appendChild(popover);

  const secondaryToggle = document.getElementById('secondaryToolbarToggle');
  if (secondaryToggle && secondaryToggle.parentNode === toolbarRight) {
    toolbarRight.insertBefore(container, secondaryToggle);
  } else {
    toolbarRight.appendChild(container);
  }

  let hideTimer = null;
  const setOpen = (open) => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    popover.hidden = !open;
    button.classList.toggle('toggled', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) updatePopoverState(activeTheme);
  };

  const scheduleClose = () => {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => setOpen(false), 180);
  };

  container.addEventListener('mouseenter', () => setOpen(true));
  container.addEventListener('mouseleave', scheduleClose);

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(popover.hidden);
  });

  popover.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    if (!popover.hidden) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) setOpen(false);
  });

  updatePopoverState(activeTheme);
}

// 1. Patch OutputScale.pixelRatio immediately before viewer.mjs renders page 1
enableHighDpiRendering();
applyThemeInstant('nord-light', false);

document.addEventListener('webviewerloaded', () => {
  enableHighDpiRendering();
  disableDestructivePageColors();
});

// 2. Mount SVG filters + toolbar UI and sync with live IDE Light/Dark mode
function onDomReady() {
  mountSvgColorFilters();
  mountToolbarUI();
  void syncWithIdeTheme(true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
} else {
  onDomReady();
}

// 3. Live-watch IDE Light/Dark changes (handles Ctrl+Alt+T immediately without reloading!)
window.addEventListener('focus', () => void syncWithIdeTheme(false));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void syncWithIdeTheme(false);
});
setInterval(() => {
  if (document.visibilityState === 'visible') void syncWithIdeTheme(false);
}, 1200);

// 4. Keep HiDPI & full-color PDF.js intact after initialization and Ctrl+S rebuilds
(async function hookViewerEvents() {
  for (let i = 0; i < 80; i++) {
    if (window.PDFViewerApplication && window.PDFViewerApplication.initializedPromise) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const app = window.PDFViewerApplication;
  if (!app?.initializedPromise) return;
  await app.initializedPromise;
  enableHighDpiRendering();
  disableDestructivePageColors();
  mountToolbarUI();

  app.eventBus?.on('pagesinit', () => {
    enableHighDpiRendering();
    disableDestructivePageColors();
    document.documentElement.setAttribute('data-doq-theme', activeTheme);
    updatePopoverState(activeTheme);
  });
})();
