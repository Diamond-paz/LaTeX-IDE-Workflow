/* ==========================================================================
   doqment-style Live PDF Viewer Theme Switcher + High-Resource Okular Engine
   for LaTeX Workshop (PDF.js)
   - High-resource silky smoothness: 60-page RAM cache, proactive neighbor
     pre-rendering (3 ahead / 2 behind), 2x-2.5x DPR, 24 MP canvas budget,
     120fps smooth notched wheel scrolling, and RAF-coalesced zero-deadzone
     pointer dragging (131% sensitivity!)
   - ZERO-DELAY Spacebar Hold-to-Pan: instant Hand tool the millisecond Space
     goes down (0 ms delay, zero accidental pen strokes!), instant snap back
     to previous tool on release; quick Space tap = fast smooth scroll down
   - Backspace / Shift+Space = fast smooth scroll up (same distance as Space)
   - PageDown / PageUp = larger smooth scroll step (~68% viewport height)
   - Dynamic shrinkable Pages sidebar (78px min, wide 14px resizer) with
     compact responsive thumbnails and slim active outline
   - Seamless Continuous Scrolling (No Spreads + Odd/Even Spreads)
   - Drag-and-drop PDF protection (prevents gray screen, opens in new tab)
   - Toolbar order: [Theme (T)] [Pen (P)] [>>]
   ========================================================================== */

const STORAGE_KEY = 'doq-pdf-theme-v2';
const IDE_MODE_KEY = 'doq-pdf-ide-mode-v2';
const SEAMLESS_KEY = 'doq-pdf-seamless-v1';

const MIN_SCALE = 0.1;
const MAX_SCALE = 10.0;
const ZOOM_DRAW_DELAY_MS = 110;
const PAGE_CACHE_MIN_SIZE = 64;
const DRAG_SENSITIVITY = 1.05; // Tuned -20% from 1.31 for crisp, controlled Okular-style drag

let isInteracting = false; // Suppresses background pre-renders during active drag/scroll/coast!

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

const THEME_IDS = Object.keys(THEMES);

let activeTheme = 'nord-light';
let lastKnownIdeMode = null;
let seamlessEnabled = false;

function hexToRgb01(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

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

function hexToRgb255(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/* ==========================================================================
   Zero-Cost GPU-Baked Page Theme Engine (0.2 ms ONCE on render, 0.00 ms on
   every scroll, drag, zoom & pen frame — exact match to <feColorMatrix>!)
   Math:
     Light themes (bg >= fg):  multiply(bg - fg) -> lighter(fg)
       => (bg - fg) * C + fg
     Dark themes  (fg >= bg):  difference(#FFF) -> multiply(fg - bg) -> lighter(bg)
       => (fg - bg) * (1 - C) + bg = (bg - fg) * C + fg
   ========================================================================== */
function bakeThemeIntoCanvas(canvas, themeId) {
  if (!canvas || !canvas.width || !canvas.height) return;
  if (canvas.dataset.doqBakedTheme === themeId) return;
  // Never double-bake an already-baked canvas of a different theme
  if (canvas.dataset.doqBakedTheme && canvas.dataset.doqBakedTheme !== 'original') return;

  const info = THEMES[themeId];
  if (!info || !info.bg || !info.fg) {
    canvas.dataset.doqBakedTheme = 'original';
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const [bR, bG, bB] = hexToRgb255(info.bg);
  const [fR, fG, fB] = hexToRgb255(info.fg);
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1.0;

  // Guarantee solid opaque white paper behind any uninitialized/transparent pixels
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  if (bR >= fR && bG >= fG && bB >= fB) {
    // Light theme (Nord Light, Firefox Sepia)
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${bR - fR}, ${bG - fG}, ${bB - fB})`;
    ctx.fillRect(0, 0, w, h);

    if (fR > 0 || fG > 0 || fB > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgb(${fR}, ${fG}, ${fB})`;
      ctx.fillRect(0, 0, w, h);
    }
  } else {
    // Dark theme (Nord Dark, Darker Obsidian, Pure B&W Inverted)
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    const mR = Math.max(0, fR - bR);
    const mG = Math.max(0, fG - bG);
    const mB = Math.max(0, fB - bB);
    if (mR < 255 || mG < 255 || mB < 255) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${mR}, ${mG}, ${mB})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (bR > 0 || bG > 0 || bB > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgb(${bR}, ${bG}, ${bB})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  ctx.restore();
  canvas.dataset.doqBakedTheme = themeId;
}

function bakeAllUnbakedPageCanvases() {
  const pv = window.PDFViewerApplication?.pdfViewer;
  if (!pv?._pages) return;
  for (const pageView of pv._pages) {
    if (pageView?.canvas && !pageView.canvas.dataset.doqBakedTheme) {
      bakeThemeIntoCanvas(pageView.canvas, activeTheme);
    }
    if (pageView?.detailView?.canvas && !pageView.detailView.canvas.dataset.doqBakedTheme) {
      bakeThemeIntoCanvas(pageView.detailView.canvas, activeTheme);
    }
  }
}

function rerenderPagesForThemeChange(newThemeId) {
  const pv = window.PDFViewerApplication?.pdfViewer;
  if (!pv?._pages) return;
  let anyReset = false;
  for (const pageView of pv._pages) {
    if (!pageView) continue;
    const c = pageView.canvas;
    const dc = pageView.detailView?.canvas;
    const mainMismatch = c && c.dataset.doqBakedTheme !== newThemeId;
    const detailMismatch = dc && dc.dataset.doqBakedTheme !== newThemeId;
    if (mainMismatch || detailMismatch) {
      if (mainMismatch && !c.dataset.doqBakedTheme && newThemeId !== 'original') {
        // Unbaked original white canvas -> bake instantaneously in place (0 ms)!
        bakeThemeIntoCanvas(c, newThemeId);
      } else {
        // Keep existing text/annotations/canvasWrapper on screen until new canvas swaps in!
        try {
          pageView.reset({
            keepAnnotationLayer: true,
            keepAnnotationEditorLayer: true,
            keepXfaLayer: true,
            keepTextLayer: true,
            keepCanvasWrapper: true,
          });
          anyReset = true;
        } catch (_) { /* ignore */ }
      }
    }
  }
  if (anyReset) {
    try {
      pv.update();
    } catch (_) { /* ignore */ }
  }
}

function enableHighDpiRendering() {
  const OutputScale = globalThis.pdfjsLib?.OutputScale;
  if (!OutputScale || OutputScale.__doqHiDpiPatched) return;
  try {
    Object.defineProperty(OutputScale, 'pixelRatio', {
      configurable: true,
      get() {
        // Crisp 1.75x-2.0x HiDPI math glyphs at ~45% less GPU VRAM & 2x faster raster vs 2.5x!
        const dpr = globalThis.devicePixelRatio || 1;
        return Math.min(2.0, Math.max(1.75, dpr));
      },
    });
    OutputScale.__doqHiDpiPatched = true;
  } catch (_) { /* ignore */ }
}

function configurePdfJsOptions() {
  if (typeof window.PDFViewerApplicationOptions !== 'undefined') {
    window.PDFViewerApplicationOptions.set('forcePageColors', false);
    window.PDFViewerApplicationOptions.set('enableHWA', true);
    window.PDFViewerApplicationOptions.set('enableWebGPU', true);
    // Keep partial canvases hidden until finished -> zero mid-render GPU flushes & zero white flash!
    window.PDFViewerApplicationOptions.set('minDurationToUpdateCanvas', 5000);
    window.PDFViewerApplicationOptions.set('maxCanvasPixels', 33554432);
    window.PDFViewerApplicationOptions.set('defaultZoomDelay', ZOOM_DRAW_DELAY_MS);
    window.PDFViewerApplicationOptions.set('cursorToolOnLoad', 1);
  }
  const app = window.PDFViewerApplication;
  if (app?.pdfViewer) {
    app.pdfViewer.pageColors = null;
    for (const pv of (app.pdfViewer._pages || [])) {
      pv.pageColors = null;
    }
    expandPageCacheBuffer(app.pdfViewer);
  }
}

function expandPageCacheBuffer(pdfViewer) {
  const buf = pdfViewer?._buffer;
  if (!buf || buf.__doqExpanded) return;
  try {
    const origResize = buf.resize.bind(buf);
    buf.resize = function (newSize, idsToKeep = null) {
      return origResize(Math.max(PAGE_CACHE_MIN_SIZE, newSize || 0), idsToKeep);
    };
    buf.resize(PAGE_CACHE_MIN_SIZE);
    buf.__doqExpanded = true;
  } catch (_) { /* ignore */ }
}

let preRenderTimer = null;
let preRenderCancelToken = 0;

function cancelPreRenderNeighbors() {
  preRenderCancelToken++;
  if (preRenderTimer) {
    clearTimeout(preRenderTimer);
    preRenderTimer = null;
  }
}

function schedulePreRenderNeighbors() {
  cancelPreRenderNeighbors();
  if (isInteracting) return;
  const myToken = preRenderCancelToken;

  // Wait 320 ms of true idle before pre-rendering neighbors -> NEVER competes with dragging/scrolling!
  preRenderTimer = setTimeout(() => {
    preRenderTimer = null;
    if (myToken !== preRenderCancelToken || isInteracting) return;
    const app = window.PDFViewerApplication;
    const pv = app?.pdfViewer;
    const rq = app?.pdfRenderingQueue;
    if (!pv || !rq || !pv._pages || pv._pages.length <= 1) return;

    const cur = (pv.currentPageNumber || 1) - 1;
    const offsets = [1, -1, 2, -2, 3];
    const queue = [];
    for (const off of offsets) {
      const idx = cur + off;
      if (idx >= 0 && idx < pv._pages.length) {
        const view = pv._pages[idx];
        if (view && view.renderingState === 0) queue.push(view);
      }
    }
    if (queue.length === 0) return;

    const kickNext = () => {
      if (myToken !== preRenderCancelToken || isInteracting || queue.length === 0) return;
      const nextView = queue.shift();
      if (!nextView || nextView.renderingState !== 0) {
        kickNext();
        return;
      }
      const runDraw = () => {
        if (myToken !== preRenderCancelToken || isInteracting || nextView.renderingState !== 0) {
          return;
        }
        try {
          if (nextView.pdfPage) {
            Promise.resolve(rq.renderView(nextView)).finally(() => setTimeout(kickNext, 45));
          } else if (pv.pdfDocument) {
            pv.pdfDocument.getPage(nextView.id).then((pdfPage) => {
              if (myToken !== preRenderCancelToken || isInteracting) return;
              if (!nextView.pdfPage) nextView.setPdfPage(pdfPage);
              if (nextView.renderingState === 0) return rq.renderView(nextView);
            }).catch(() => {}).finally(() => setTimeout(kickNext, 45));
          } else {
            kickNext();
          }
        } catch (_) {
          kickNext();
        }
      };
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(runDraw, { timeout: 300 });
      } else {
        setTimeout(runDraw, 32);
      }
    };

    kickNext();
  }, 320);
}

function applyThemeInstant(themeId, persist = true) {
  if (!THEMES[themeId]) themeId = 'nord-light';
  const changed = themeId !== activeTheme;
  activeTheme = themeId;
  document.documentElement.setAttribute('data-doq-theme', themeId);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, themeId);
    } catch (_) { /* ignore */ }
  }
  updatePopoverState(themeId);
  if (changed) {
    rerenderPagesForThemeChange(themeId);
  }
  scheduleScrollbarContactCheck();
  document.dispatchEvent(new CustomEvent('doq:theme-changed', { detail: { themeId } }));
}

/** Page and text color of the active theme */
globalThis.__doqThemeColors = () => ({
  bg: THEMES[activeTheme].bg || '#FFFFFF',
  fg: THEMES[activeTheme].fg || '#000000',
});

function cycleTheme(step = 1) {
  const idx = THEME_IDS.indexOf(activeTheme);
  const next = THEME_IDS[(idx + step + THEME_IDS.length) % THEME_IDS.length];
  applyThemeInstant(next, true);
  showHudToast(`Theme: ${THEMES[next].label}`);
}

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
  return null; // Not known, for example while the editor's server restarts
}

function systemMode() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch (_) { /* ignore */ }
  return 'light';
}

/** Only a real change of the editor between light and dark replaces the theme that was chosen here. */
async function syncWithIdeTheme(isInitial = false) {
  let ideMode = await fetchLiveIdeMode();
  if (isInitial) {
    let savedMode = null;
    let savedTheme = null;
    try {
      savedMode = localStorage.getItem(IDE_MODE_KEY);
      savedTheme = localStorage.getItem(STORAGE_KEY);
    } catch (_) { /* ignore */ }
    ideMode = ideMode || savedMode || systemMode();
    const modeDefault = ideMode === 'dark' ? 'nord-dark' : 'nord-light';

    lastKnownIdeMode = ideMode;
    try { localStorage.setItem(IDE_MODE_KEY, ideMode); } catch (_) { /* ignore */ }

    if (savedMode === ideMode && savedTheme && THEMES[savedTheme]) {
      applyThemeInstant(savedTheme, false);
    } else {
      applyThemeInstant(modeDefault, true);
    }
    return;
  }

  if (ideMode !== null && lastKnownIdeMode !== null && ideMode !== lastKnownIdeMode) {
    lastKnownIdeMode = ideMode;
    try { localStorage.setItem(IDE_MODE_KEY, ideMode); } catch (_) { /* ignore */ }
    applyThemeInstant(ideMode === 'dark' ? 'nord-dark' : 'nord-light', true);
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

let hudTimer = null;

function ensureHud() {
  let hud = document.getElementById('doqZoomHud');
  if (!hud && document.body) {
    hud = document.createElement('div');
    hud.id = 'doqZoomHud';
    hud.setAttribute('aria-live', 'polite');
    document.body.appendChild(hud);
  }
  return hud;
}

function showHudToast(text, durationMs = 700) {
  const hud = ensureHud();
  if (!hud) return;
  hud.textContent = text;
  hud.classList.add('visible');
  if (hudTimer) clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    hud.classList.remove('visible');
  }, durationMs);
}

globalThis.__doqShowToast = showHudToast;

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
  button.title = 'PDF Reading Theme (T)';
  button.setAttribute('aria-label', 'PDF Reading Theme (T)');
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
    swatch.title = `${info.label} (T to cycle)`;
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

  const penContainer = document.getElementById('doqPenContainer');
  const secondaryToggle = document.getElementById('secondaryToolbarToggle');
  if (penContainer && penContainer.parentNode === toolbarRight) {
    toolbarRight.insertBefore(container, penContainer);
  } else if (secondaryToggle && secondaryToggle.parentNode === toolbarRight) {
    toolbarRight.insertBefore(container, secondaryToggle);
  } else {
    toolbarRight.appendChild(container);
  }

  // Mount "Open in Zournal++" button right beside the Theme & Pen icons
  if (!document.getElementById('doqZournalContainer')) {
    const zContainer = document.createElement('div');
    zContainer.id = 'doqZournalContainer';
    zContainer.className = 'toolbarButtonWithContainer';

    const zBtn = document.createElement('button');
    zBtn.id = 'doqOpenZournalButton';
    zBtn.type = 'button';
    zBtn.title = 'Open in Zournal++';
    zBtn.setAttribute('aria-label', 'Open in Zournal++');

    const img = document.createElement('img');
    img.src = 'zournal-open-icon.png';
    img.alt = 'Open in Zournal++';
    img.draggable = false;
    zBtn.appendChild(img);

    zBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const page = window.PDFViewerApplication?.pdfViewer?.currentPageNumber || 1;
      document.dispatchEvent(new CustomEvent('doq:open-in-zournal', { detail: { page } }));
      showHudToast('Opening in Zournal++...', 900);
    });

    zContainer.appendChild(zBtn);
    toolbarRight.insertBefore(zContainer, container);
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

/* ==========================================================================
   Seamless Continuous Scrolling (No Spreads + Odd/Even Spreads)
   ========================================================================== */
function setSeamlessMode(enabled, persist = true, toast = false) {
  seamlessEnabled = Boolean(enabled);
  const app = window.PDFViewerApplication;
  if (seamlessEnabled && app?.pdfViewer && app.pdfViewer.scrollMode !== 0) {
    app.pdfViewer.scrollMode = 0;
  }
  document.documentElement.setAttribute('data-doq-seamless', seamlessEnabled ? 'true' : 'false');

  const btn = document.getElementById('doqScrollSeamless');
  if (btn) {
    btn.classList.toggle('toggled', seamlessEnabled);
    btn.setAttribute('aria-checked', String(seamlessEnabled));
  }

  if (persist) {
    try {
      localStorage.setItem(SEAMLESS_KEY, seamlessEnabled ? '1' : '0');
    } catch (_) { /* ignore */ }
  }

  requestAnimationFrame(() => {
    try {
      app?.pdfViewer?.update?.();
    } catch (_) { /* ignore */ }
    scheduleScrollbarContactCheck();
  });

  if (toast) {
    showHudToast(`Seamless Scroll: ${seamlessEnabled ? 'ON' : 'OFF'}`);
  }
}

function mountSeamlessScrollOption() {
  if (document.getElementById('doqScrollSeamless')) return;
  const scrollVertical = document.getElementById('scrollVertical');
  if (!scrollVertical || !scrollVertical.parentNode) return;

  const btn = document.createElement('button');
  btn.id = 'doqScrollSeamless';
  btn.className = 'toolbarButton labeled';
  btn.type = 'button';
  btn.tabIndex = 0;
  btn.setAttribute('role', 'checkbox');
  btn.setAttribute('aria-checked', String(seamlessEnabled));
  btn.title = 'Seamless Scrolling — Attach pages with no gap (M)';

  const icon = createSvgIcon([
    { tag: 'rect', x: '4', y: '2.5', width: '12', height: '15', rx: '1.5' },
    { tag: 'line', x1: '4', y1: '10', x2: '16', y2: '10', 'stroke-dasharray': '2 2' },
  ]);
  icon.classList.add('doq-menu-icon');

  const span = document.createElement('span');
  span.textContent = 'Seamless Scrolling';

  btn.appendChild(icon);
  btn.appendChild(span);

  scrollVertical.insertAdjacentElement('afterend', btn);

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setSeamlessMode(!seamlessEnabled, true, true);
    try {
      window.PDFViewerApplication?.secondaryToolbar?.close?.();
    } catch (_) { /* ignore */ }
  });

  try {
    if (localStorage.getItem(SEAMLESS_KEY) === '1') {
      setSeamlessMode(true, false, false);
    }
  } catch (_) { /* ignore */ }
}

/* ==========================================================================
   Dynamic Resizable Left Pages Sidebar
   ========================================================================== */
let sidebarObserverMounted = false;

function updateSidebarLayoutMetrics(sidebarEl) {
  if (!sidebarEl) return;
  const w = sidebarEl.getBoundingClientRect().width;
  if (!w || w < 20) return;

  const padX = Math.round(Math.max(5, Math.min(12, w * 0.055)));
  const scrollbarAllowance = 14;
  const thumbW = Math.round(Math.max(48, Math.min(220, w - padX * 2 - scrollbarAllowance)));
  const borderW = Math.max(1.5, Math.min(2.8, w * 0.012)).toFixed(2);
  const gapY = Math.round(Math.max(6, Math.min(11, w * 0.048)));
  const badgeFont = Math.round(Math.max(9, Math.min(11, w * 0.065)));

  const root = document.documentElement;
  root.style.setProperty('--doq-thumb-width', `${thumbW}px`);
  root.style.setProperty('--doq-thumb-border', `${borderW}px`);
  root.style.setProperty('--doq-thumb-gap', `${gapY}px`);
  root.style.setProperty('--doq-thumb-pad-x', `${padX}px`);
  root.style.setProperty('--doq-badge-font', `${badgeFont}px`);
  root.classList.toggle('doq-sidebar-narrow', w < 155);

  const vm = document.getElementById('viewsManager');
  if (vm) {
    vm.style.setProperty('--image-border-width', `${borderW}px`);
  }
  const tv5 = document.getElementById('thumbnailsView');
  if (tv5) {
    tv5.style.setProperty('--thumbnail-width', `${thumbW}px`);
    tv5.style.setProperty('--image-border-width', `${borderW}px`);
  }
  const tv4 = document.getElementById('thumbnailView');
  if (tv4) {
    tv4.style.setProperty('--thumbnail-width', `${thumbW}px`);
  }

  const resizer = document.getElementById('viewsManagerResizer');
  if (resizer) {
    resizer.setAttribute('aria-valuemin', '78');
  }
}

function mountDynamicSidebar() {
  if (sidebarObserverMounted) return;
  const sidebarEl = document.getElementById('viewsManager') || document.getElementById('sidebarContainer');
  if (!sidebarEl) return;
  sidebarObserverMounted = true;

  updateSidebarLayoutMetrics(sidebarEl);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => updateSidebarLayoutMetrics(sidebarEl));
    ro.observe(sidebarEl);
  }
}

/* ==========================================================================
   Dynamic Edge-Touching Scrollbar Detector (Debounced — ZERO Layout Reads During Drag!)
   ========================================================================== */
let sbCheckTimer = null;

function checkScrollbarContactNow() {
  sbCheckTimer = null;
  if (isInteracting) return;
  const container = document.getElementById('viewerContainer');
  if (!container) return;

  const cRect = container.getBoundingClientRect();
  const innerRight = cRect.left + container.clientWidth;

  const app = window.PDFViewerApplication;
  const curIdx = Math.max(0, (app?.pdfViewer?.currentPageNumber || 1) - 1);
  const pageView = app?.pdfViewer?._pages?.[curIdx] || app?.pdfViewer?._pages?.[0];
  const pageEl = pageView?.div || container.querySelector('.pdfViewer .page');

  let touching = false;
  if (pageEl) {
    const paper = pageEl.querySelector('.canvasWrapper') || pageEl;
    const pRect = paper.getBoundingClientRect();
    if (pRect.width > 0 && pRect.right >= innerRight - 4) {
      touching = true;
    }
  }

  const nextVal = touching ? 'true' : 'false';
  if (document.documentElement.getAttribute('data-doq-sb-touching') !== nextVal) {
    document.documentElement.setAttribute('data-doq-sb-touching', nextVal);
  }
}

function scheduleScrollbarContactCheck(delayMs = 140) {
  if (sbCheckTimer) clearTimeout(sbCheckTimer);
  sbCheckTimer = setTimeout(checkScrollbarContactNow, delayMs);
}

/* ==========================================================================
   Drag-and-Drop PDF Opener (Opens Dropped PDF Directly in a New Tab!)
   - Reads ALL dataTransfer MIME types (including VS Code's vnd.code.uri-list)
   - Captures File metadata + File handles so even Windows Explorer drops where
     Electron hides File.path resolve on disk or stream cleanly to a new tab!
   ========================================================================== */
function mountDragDropProtection() {
  const isExternalFileDrag = (e) => {
    const dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    const target = e.target;
    if (target?.closest?.('#thumbnailsView') && !Array.from(dt.types).includes('Files')) {
      return false;
    }
    const types = Array.from(dt.types);
    return (
      types.includes('Files') ||
      types.includes('text/uri-list') ||
      types.includes('resourceurls') ||
      types.includes('codefiles') ||
      types.includes('application/vnd.code.uri-list') ||
      types.includes('application/vnd.code.tree.explorer')
    );
  };

  window.addEventListener('dragover', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  }, { capture: true });

  window.addEventListener('drop', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();

    const dt = e.dataTransfer;
    const candidates = [];

    // Inspect EVERY available MIME type (covers VS Code Explorer, Windows Explorer, browsers)
    const mimeSet = new Set([
      'application/vnd.code.uri-list',
      'resourceurls',
      'codefiles',
      'text/uri-list',
      'text/plain',
      ...Array.from(dt.types || []).filter((t) => t !== 'Files'),
    ]);

    const pushStrings = (val) => {
      if (typeof val === 'string') {
        for (const line of val.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) candidates.push(trimmed);
        }
      } else if (Array.isArray(val)) {
        for (const item of val) pushStrings(item);
      } else if (val && typeof val === 'object') {
        for (const k of ['path', 'fsPath', 'external', 'uri', 'url']) {
          if (typeof val[k] === 'string') candidates.push(val[k]);
        }
      }
    };

    for (const mime of mimeSet) {
      try {
        const raw = dt.getData(mime);
        if (!raw) continue;
        const t = raw.trim();
        if (t.startsWith('[') || t.startsWith('{')) {
          try {
            pushStrings(JSON.parse(t));
            continue;
          } catch (_) { /* fall through to line split */ }
        }
        pushStrings(raw);
      } catch (_) { /* ignore */ }
    }

    const fileNames = [];
    const fileMeta = [];
    const droppedPdfFiles = [];
    if (dt.files && dt.files.length > 0) {
      for (const f of dt.files) {
        if (f.path) candidates.push(f.path);
        if (f.name && /\.pdf$/i.test(f.name)) {
          fileNames.push(f.name);
          fileMeta.push({ name: f.name, size: f.size, lastModified: f.lastModified });
          droppedPdfFiles.push(f);
        }
      }
    }

    const pdfTargets = Array.from(new Set(candidates.filter((c) => /\.pdf(?:$|\?|#)/i.test(c))));
    const pdfNames = Array.from(new Set(fileNames));

    if (pdfTargets.length > 0 || pdfNames.length > 0) {
      document.dispatchEvent(new CustomEvent('doq:open-dropped-pdf', {
        detail: {
          targets: pdfTargets,
          names: pdfNames,
          fileMeta,
          files: droppedPdfFiles,
        },
      }));
    } else {
      showHudToast('Only PDF files can be opened here', 1200);
    }
  }, { capture: true });
}

/* ==========================================================================
   Button Hover Tooltips
   ========================================================================== */
function enhanceButtonTooltips() {
  const map = [
    ['viewsManagerToggleButton', 'Pages Sidebar (X)'],
    ['sidebarToggle', 'Pages Sidebar (X)'],
    ['doqThemeButton', 'PDF Reading Theme (T)'],
    ['doqPenButton', 'Pen Tool (P) — Highlighter (L), Eraser (E)'],
    ['doqScrollSeamless', 'Seamless Scrolling (M)'],
    ['cursorHandTool', 'Hand Tool (H) — or hold Spacebar'],
    ['cursorSelectTool', 'Text Selection Tool (S)'],
    ['scrollVertical', 'Vertical Scrolling'],
    ['spreadNone', 'No Spreads (V to cycle)'],
    ['spreadOdd', 'Odd Spreads (V to cycle)'],
    ['spreadEven', 'Even Spreads (V to cycle)'],
    ['zoomIn', 'Zoom In (Ctrl+= / Ctrl+Wheel)'],
    ['zoomOut', 'Zoom Out (Ctrl+- / Ctrl+Wheel)'],
    ['scaleSelect', 'Zoom Level (W: Fit Width/Page)'],
    ['previous', 'Previous Page (Left Arrow)'],
    ['next', 'Next Page (Right Arrow)'],
  ];
  for (const [id, title] of map) {
    const el = document.getElementById(id);
    if (el) el.title = title;
  }
}

/* ==========================================================================
   Okular-Grade Navigation Engine
   - Zero-delay Spacebar Hold-to-Pan (0 ms activation, 0 ms release!)
   - RAF-coalesced zero-deadzone Hand Drag @ 131% sensitivity
   - Fast smooth Space / Backspace / PageDown / PageUp
   ========================================================================== */
let okularUxMounted = false;
let unusedZoomFactor = 1.0;
let unusedZoomResetTimer = null;

function applyContinuousZoom(rawFactor, origin) {
  const app = window.PDFViewerApplication;
  const pdfViewer = app?.pdfViewer;
  if (!pdfViewer || !pdfViewer.pdfDocument || pdfViewer.isInPresentationMode) return;

  const cur = pdfViewer.currentScale || 1.0;
  unusedZoomFactor *= rawFactor;

  if (unusedZoomResetTimer) clearTimeout(unusedZoomResetTimer);
  unusedZoomResetTimer = setTimeout(() => {
    unusedZoomFactor = 1.0;
  }, 260);

  const desired = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cur * unusedZoomFactor));
  const rounded = Math.round(desired * 100) / 100;
  if (rounded === Math.round(cur * 100) / 100) {
    if ((rawFactor > 1 && cur >= MAX_SCALE) || (rawFactor < 1 && cur <= MIN_SCALE)) {
      unusedZoomFactor = 1.0;
    }
    return;
  }

  const effectiveFactor = rounded / cur;
  unusedZoomFactor = desired / rounded;
  if (!Number.isFinite(unusedZoomFactor) || unusedZoomFactor <= 0) {
    unusedZoomFactor = 1.0;
  }

  pdfViewer.updateScale({
    drawingDelay: ZOOM_DRAW_DELAY_MS,
    scaleFactor: effectiveFactor,
    origin,
  });
  showHudToast(`${Math.round(rounded * 100)}%`, 650);
  scheduleScrollbarContactCheck();
}

function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

function isInteractiveElement(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(
    target.closest(
      'a[href], input, textarea, button, select, option, #toolbarContainer, #secondaryToolbar, #sidebarContainer, #viewsManager, #doqPenPopover, .annotationLayer a'
    )
  );
}

function isInsideViewerClientArea(container, clientX, clientY) {
  const rect = container.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX < rect.left + container.clientWidth &&
    clientY >= rect.top &&
    clientY < rect.top + container.clientHeight
  );
}

function togglePagesSidebar() {
  const btn = document.getElementById('viewsManagerToggleButton') || document.getElementById('sidebarToggle');
  if (btn) {
    btn.click();
    return;
  }
  try {
    window.PDFViewerApplication?.viewsManager?.toggle?.();
  } catch (_) { /* ignore */ }
}

function cycleSpreadsMode() {
  const app = window.PDFViewerApplication;
  const pdfViewer = app?.pdfViewer;
  if (!pdfViewer) return;
  const labels = ['No Spreads', 'Odd Spreads', 'Even Spreads'];
  const next = ((pdfViewer.spreadMode || 0) + 1) % 3;
  pdfViewer.spreadMode = next;
  showHudToast(`Spreads: ${labels[next]}`);
  scheduleScrollbarContactCheck();
}

function toggleFitWidthPage() {
  const app = window.PDFViewerApplication;
  const pdfViewer = app?.pdfViewer;
  if (!pdfViewer) return;
  if (pdfViewer.currentScaleValue === 'page-width') {
    pdfViewer.currentScaleValue = 'page-fit';
    showHudToast('Zoom: Fit Page');
  } else {
    pdfViewer.currentScaleValue = 'page-width';
    showHudToast('Zoom: Fit Width');
  }
  scheduleScrollbarContactCheck();
}

function switchCursorToolAndExitInk(toolId, label) {
  document.dispatchEvent(new CustomEvent('doq:exit-ink'));
  try {
    window.PDFViewerApplication?.pdfCursorTools?.switchTool(toolId);
  } catch (_) { /* ignore */ }
  showHudToast(label);
}

function mountOkularUX() {
  if (okularUxMounted) return;
  const container = document.getElementById('viewerContainer');
  if (!container) return;
  okularUxMounted = true;

  // --- A. Fast, Silky 120fps Smooth Scroll Animator ---
  let stepRaf = 0;
  let stepRemY = 0;
  let stepRemX = 0;
  let stepTau = 26;
  let stepLastTs = 0;

  function stopSmoothScroll() {
    if (stepRaf) {
      cancelAnimationFrame(stepRaf);
      stepRaf = 0;
    }
    stepRemY = 0;
    stepRemX = 0;
    if (!handActive && !coastRaf) isInteracting = false;
  }

  function smoothScrollBy(deltaX, deltaY, tauMs = 26) {
    stopKineticCoast();
    cancelPreRenderNeighbors();
    isInteracting = true;
    if (deltaY !== 0 && stepRemY !== 0 && Math.sign(stepRemY) !== Math.sign(deltaY)) {
      stepRemY = 0;
    }
    if (deltaX !== 0 && stepRemX !== 0 && Math.sign(stepRemX) !== Math.sign(deltaX)) {
      stepRemX = 0;
    }
    stepRemX += deltaX;
    stepRemY += deltaY;
    stepTau = tauMs;
    if (stepRaf) return;
    stepLastTs = performance.now();
    let smoothAccX = container.scrollLeft;
    let smoothAccY = container.scrollTop;
    const smoothMaxX = Math.max(0, container.scrollWidth - container.clientWidth);
    const smoothMaxY = Math.max(0, container.scrollHeight - container.clientHeight);

    const tick = (now) => {
      const dt = Math.min(34, Math.max(1, now - stepLastTs));
      stepLastTs = now;
      const alpha = 1 - Math.exp(-dt / stepTau);
      const moveX = Math.abs(stepRemX) < 1.0 ? stepRemX : stepRemX * alpha;
      const moveY = Math.abs(stepRemY) < 1.0 ? stepRemY : stepRemY * alpha;

      const nextX = Math.max(0, Math.min(smoothMaxX, smoothAccX + moveX));
      const nextY = Math.max(0, Math.min(smoothMaxY, smoothAccY + moveY));
      const hitWallX = moveX !== 0 && nextX === smoothAccX;
      const hitWallY = moveY !== 0 && nextY === smoothAccY;
      smoothAccX = nextX;
      smoothAccY = nextY;
      if (moveX !== 0) container.scrollLeft = smoothAccX;
      if (moveY !== 0) container.scrollTop = smoothAccY;
      stepRemX -= moveX;
      stepRemY -= moveY;

      if (hitWallY) stepRemY = 0;
      if (hitWallX) stepRemX = 0;

      if (Math.abs(stepRemY) < 0.6 && Math.abs(stepRemX) < 0.6) {
        stopSmoothScroll();
        scheduleScrollbarContactCheck(80);
        schedulePreRenderNeighbors();
        return;
      }
      stepRaf = requestAnimationFrame(tick);
    };
    stepRaf = requestAnimationFrame(tick);
  }

  // --- B. Smooth Wheel Scroll + Continuous 1% Ctrl+Wheel Zoom ---
  container.addEventListener('wheel', (evt) => {
    stopKineticCoast();

    if (evt.ctrlKey || evt.metaKey) {
      stopSmoothScroll();
      const app = window.PDFViewerApplication;
      if (!app?.pdfViewer || app.pdfViewer.isInPresentationMode || app.overlayManager?.active) {
        return;
      }
      evt.preventDefault();
      evt.stopImmediatePropagation();

      let dy = evt.deltaY;
      if (evt.deltaMode === WheelEvent.DOM_DELTA_LINE) dy *= 32;
      else if (evt.deltaMode === WheelEvent.DOM_DELTA_PAGE) dy *= 300;
      dy = Math.max(-220, Math.min(220, dy));
      const factor = Math.exp(-dy * 0.00058);
      applyContinuousZoom(factor, [evt.clientX, evt.clientY]);
      return;
    }

    const isNotchedWheel =
      evt.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
      (evt.deltaX === 0 && Math.abs(evt.deltaY) >= 48);

    if (isNotchedWheel && !evt.altKey) {
      evt.preventDefault();
      let dy = evt.deltaY;
      if (evt.deltaMode === WheelEvent.DOM_DELTA_LINE) dy *= 36;
      else if (evt.deltaMode === WheelEvent.DOM_DELTA_PAGE) dy *= container.clientHeight * 0.42;
      const dx = evt.shiftKey ? dy : evt.deltaX;
      const finalY = evt.shiftKey ? 0 : dy;
      smoothScrollBy(dx, finalY, 28);
    } else {
      stopSmoothScroll();
    }
  }, { capture: true, passive: false });

  // --- C. RAF-Coalesced Zero-Deadzone Kinetic Hand Drag (131% Sensitivity) ---
  let coastRaf = 0;
  let coastVx = 0;
  let coastVy = 0;
  let coastLastTs = 0;

  function stopKineticCoast() {
    if (coastRaf) {
      cancelAnimationFrame(coastRaf);
      coastRaf = 0;
    }
    coastVx = 0;
    coastVy = 0;
    if (!handActive) isInteracting = false;
  }

  function startKineticCoast(vx, vy) {
    stopKineticCoast();
    stopSmoothScroll();
    cancelPreRenderNeighbors();
    isInteracting = true;
    coastVx = vx;
    coastVy = vy;
    coastLastTs = performance.now();
    let coastAccX = container.scrollLeft;
    let coastAccY = container.scrollTop;

    const step = (now) => {
      const dt = Math.min(34, Math.max(1, now - coastLastTs));
      coastLastTs = now;
      const decay = Math.exp(-dt / 170);
      coastVx *= decay;
      coastVy *= decay;

      const prevTop = container.scrollTop;
      const prevLeft = container.scrollLeft;
      coastAccX += coastVx * dt;
      coastAccY += coastVy * dt;
      container.scrollLeft = coastAccX;
      container.scrollTop = coastAccY;

      const moved = container.scrollTop !== prevTop || container.scrollLeft !== prevLeft;
      if (!moved || Math.hypot(coastVx, coastVy) < 0.035) {
        stopKineticCoast();
        scheduleScrollbarContactCheck(80);
        schedulePreRenderNeighbors();
        return;
      }
      coastRaf = requestAnimationFrame(step);
    };

    coastRaf = requestAnimationFrame(step);
  }

  // --- D. ZERO-DELAY Spacebar Hold-to-Pan (0 ms activation & 0 ms restore!) ---
  let spaceHeld = false;
  let spaceShiftAtDown = false;
  let spaceDownTs = 0;
  let spacePanned = false; // This hold was used for something, so its release is not a tap
  let spaceHoverStart = null;
  const SPACE_TAP_SLOP_PX = 8;

  const isSpaceKey = (e) => e.code === 'Space' || e.key === ' ' || e.keyCode === 32;
  const isInkStrokeActive = () => Boolean(window.__doqInkApi?.isDrawing?.());

  function engageSpacePanImmediate(shiftKey, canTap) {
    stopKineticCoast();
    spaceHeld = true;
    spaceShiftAtDown = shiftKey;
    spaceDownTs = performance.now();
    spacePanned = !canTap || handActive || midActive || isInkStrokeActive();
    spaceHoverStart = null;
    // Set attributes synchronously on keydown frame 0 so ink/select NEVER steal drags!
    document.documentElement.setAttribute('data-doq-space-pan', 'true');
    document.documentElement.classList.add('doq-space-panning');
    document.dispatchEvent(new CustomEvent('doq:cursor-refresh'));
  }

  function releaseSpacePanImmediate(performTapScroll = false) {
    if (!spaceHeld) return;
    const wasTap = performTapScroll && !spacePanned && (performance.now() - spaceDownTs < 220);
    const shiftHeld = spaceShiftAtDown;
    spaceHeld = false;
    spacePanned = false;
    // The pan belongs to the key: stop here even if the button or pen tip is still down
    if (handActive && handFromSpace) endHandPan({ coast: false });
    document.documentElement.removeAttribute('data-doq-space-pan');
    document.documentElement.classList.remove('doq-space-panning');
    document.dispatchEvent(new CustomEvent('doq:cursor-refresh'));
    if (wasTap) {
      const dist = Math.round(container.clientHeight * 0.42);
      smoothScrollBy(0, shiftHeld ? -dist : dist, 26);
    }
  }

  // By key, position and key code: pen drivers send 'E' without a position, and
  // other keyboard layouts report a different character for the same key.
  const isEraserKey = (e) => e.key?.toLowerCase() === 'e' || e.code === 'KeyE' || e.keyCode === 69;

  // Stylus buttons that drivers report apart from the pen: Button 1 as the key 'E',
  // Button 2 as the right button of a mouse. They act together with the tip of the pen.
  let button1Held = false;
  let button2Held = false;
  let lastPenTs = -Infinity;
  const PEN_IN_USE_MS = 1500;
  const isZoomButtonHeld = () => button2Held || (spaceHeld && button1Held);

  window.addEventListener('keyup', (e) => {
    if (isSpaceKey(e) && spaceHeld) {
      e.preventDefault();
      e.stopImmediatePropagation();
      releaseSpacePanImmediate(true);
      return;
    }
    // Whatever modifiers are down by now, the release must end the temporary eraser
    if (isEraserKey(e)) {
      button1Held = false;
      document.dispatchEvent(new CustomEvent('doq:eraser-key-up'));
    }
  }, { capture: true });

  window.addEventListener('pointerup', (e) => {
    if (e.button === 2 && e.pointerType === 'mouse') button2Held = false;
  }, { capture: true, passive: true });

  window.addEventListener('blur', () => {
    button1Held = false;
    button2Held = false;
    if (spaceHeld) releaseSpacePanImmediate(false);
  });

  // --- E. Keyboard Navigation & Shortcuts ---
  document.addEventListener('keydown', (e) => {
    if (isEditableTarget(e.target) || e.target?.closest?.('dialog, #doqStylusModal')) return;
    const app = window.PDFViewerApplication;
    if (app?.pdfViewer?.isInPresentationMode || app?.overlayManager?.active) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:save-ink'));
      return;
    }

    const penPopOpen = document.documentElement.getAttribute('data-doq-pen-popover-open') === 'true';
    if (penPopOpen && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(e.code)) {
      return;
    }

    // Spacebar: instant 0 ms Hand pan on down; short tap (< 220 ms) scrolls on up
    if (isSpaceKey(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      // A repeat without a hold means focus came back while the key stayed down
      if (!spaceHeld) engageSpacePanImmediate(e.shiftKey, !e.repeat);
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'Backspace') {
        e.preventDefault();
        e.stopImmediatePropagation();
        smoothScrollBy(0, -Math.round(container.clientHeight * 0.42), 26);
        return;
      }
      if (e.code === 'PageDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        smoothScrollBy(0, Math.round(container.clientHeight * 0.68), 28);
        return;
      }
      if (e.code === 'PageUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        smoothScrollBy(0, -Math.round(container.clientHeight * 0.68), 28);
        return;
      }
    }

    stopKineticCoast();

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const keyLower = e.key.toLowerCase();

    if (keyLower === 'f5' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:reload-ink'));
      return;
    }
    if (keyLower === 'p' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:pen-hotkey'));
      return;
    }
    if (keyLower === 'l' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:highlighter-hotkey'));
      return;
    }
    if (isEraserKey(e) && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      button1Held = true;
      if (spaceHeld) {
        spacePanned = true; // Space + Button 1 is the Magnifying Glass, once the tip touches
      } else if (!e.repeat) {
        document.dispatchEvent(new CustomEvent('doq:eraser-key-down'));
      }
      return;
    }
    if (keyLower === 'h' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      switchCursorToolAndExitInk(1, 'Hand Tool (H)');
      return;
    }
    if (keyLower === 's' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      switchCursorToolAndExitInk(0, 'Text Selection (S)');
      return;
    }
    if (keyLower === 't') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cycleTheme(e.shiftKey ? -1 : 1);
      return;
    }
    if (keyLower === 'x' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      togglePagesSidebar();
      return;
    }
    if (keyLower === 'c' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:cycle-color'));
      return;
    }
    if (keyLower === 'b' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('doq:cycle-brush'));
      return;
    }
    if (keyLower === 'm' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      setSeamlessMode(!seamlessEnabled, true, true);
      return;
    }
    if (keyLower === 'v' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      cycleSpreadsMode();
      return;
    }
    if (keyLower === 'w' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleFitWidthPage();
      return;
    }
  }, { capture: true });

  document.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('#cursorHandTool, #cursorSelectTool');
    if (btn) {
      document.dispatchEvent(new CustomEvent('doq:exit-ink'));
    }
  }, { capture: true });

  // Active Hand-Pan state (Sub-pixel float accumulator + RAF coalescing = zero jitter!)
  let handActive = false;
  let handPointerId = -1;
  let handFromSpace = false;
  let handMoved = false;
  let handLastX = 0;
  let handLastY = 0;
  let handLastTs = 0;
  let handEmaSpeed = 0;
  let handSamples = [];
  let dragAccX = 0;
  let dragAccY = 0;
  let dragMaxX = 0;
  let dragMaxY = 0;
  let dragDirty = false;
  let dragFlushRaf = 0;

  function flushPendingDragScroll() {
    dragFlushRaf = 0;
    if (!dragDirty) return;
    dragDirty = false;
    container.scrollLeft = dragAccX;
    container.scrollTop = dragAccY;
  }

  function endHandPan({ coast = true } = {}) {
    if (!handActive) return;
    if (dragFlushRaf) {
      cancelAnimationFrame(dragFlushRaf);
      flushPendingDragScroll();
    }
    const wasMoved = handMoved && coast;
    const pid = handPointerId;
    handActive = false;
    handFromSpace = false;
    handMoved = false;
    handPointerId = -1;
    isInteracting = false;
    try { container.releasePointerCapture(pid); } catch (_) { /* ignore */ }
    document.documentElement.classList.remove('doq-hand-grabbing');
    window.removeEventListener('pointermove', onHandPointerMove, true);
    window.removeEventListener('pointerup', onHandPointerUp, true);
    window.removeEventListener('pointercancel', endHandPan, true);
    window.removeEventListener('blur', endHandPan);

    if (!wasMoved || handSamples.length === 0) {
      scheduleScrollbarContactCheck(100);
      schedulePreRenderNeighbors();
      return;
    }

    const now = performance.now();
    const recent = handSamples.filter((s) => now - s.t <= 55);
    if (recent.length === 0) {
      scheduleScrollbarContactCheck(100);
      schedulePreRenderNeighbors();
      return;
    }

    let sumDx = 0;
    let sumDy = 0;
    for (const s of recent) {
      sumDx += s.dx;
      sumDy += s.dy;
    }
    const span = Math.max(14, now - recent[0].t);
    const vx = sumDx / span;
    const vy = sumDy / span;
    const speed = Math.hypot(vx, vy);
    // Smooth coast curve tuned proportionally (-20% calmer sensitivity)
    if (speed > 0.24) {
      const capped = Math.min(2.3, speed * 0.82);
      const ratio = capped / speed;
      startKineticCoast(vx * ratio, vy * ratio);
    } else {
      scheduleScrollbarContactCheck(100);
      schedulePreRenderNeighbors();
    }
  }

  function startHandPan(e, fromSpace) {
    e.preventDefault();
    e.stopPropagation();
    cancelPreRenderNeighbors();
    isInteracting = true;
    handActive = true;
    handPointerId = e.pointerId;
    handFromSpace = fromSpace;
    handMoved = false;
    handLastX = e.clientX;
    handLastY = e.clientY;
    handLastTs = performance.now();
    handEmaSpeed = 0;
    handSamples = [];
    dragAccX = container.scrollLeft;
    dragAccY = container.scrollTop;
    dragMaxX = Math.max(0, container.scrollWidth - container.clientWidth);
    dragMaxY = Math.max(0, container.scrollHeight - container.clientHeight);
    dragDirty = false;
    document.documentElement.classList.add('doq-hand-grabbing');
    try { container.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    window.addEventListener('pointermove', onHandPointerMove, true);
    window.addEventListener('pointerup', onHandPointerUp, true);
    window.addEventListener('pointercancel', endHandPan, true);
    window.addEventListener('blur', endHandPan);
  }

  function onHandPointerMove(e) {
    if (!handActive || e.pointerId !== handPointerId) return;
    if ((e.buttons & 1) === 0) {
      endHandPan();
      return;
    }
    if (e.pointerType === 'pen' && isZoomButtonHeld()) {
      endHandPan({ coast: false });
      startMiddleZoom(e, 1);
      return;
    }
    const now = performance.now();
    const dx = e.clientX - handLastX;
    const dy = e.clientY - handLastY;
    if (dx === 0 && dy === 0) return;

    handMoved = true;
    e.preventDefault();
    e.stopPropagation();

    const dt = Math.max(4, now - handLastTs);
    const instSpeed = Math.hypot(dx, dy) / dt;
    handEmaSpeed = handEmaSpeed * 0.6 + instSpeed * 0.4;

    // 131% base & ramp sensitivity with floating-point sub-pixel accumulation (zero truncation!)
    const rawGain = handEmaSpeed <= 0.45
      ? 1.0
      : 1.0 + Math.min(1.8, Math.pow((handEmaSpeed - 0.45) * 1.05, 1.15));
    const gain = rawGain * DRAG_SENSITIVITY;

    const scrollDx = -dx * gain;
    const scrollDy = -dy * gain;
    dragAccX = Math.max(0, Math.min(dragMaxX, dragAccX + scrollDx));
    dragAccY = Math.max(0, Math.min(dragMaxY, dragAccY + scrollDy));
    dragDirty = true;
    if (!dragFlushRaf) {
      dragFlushRaf = requestAnimationFrame(flushPendingDragScroll);
    }

    handSamples.push({ t: now, dx: scrollDx, dy: scrollDy });
    if (handSamples.length > 10) handSamples.shift();

    handLastX = e.clientX;
    handLastY = e.clientY;
    handLastTs = now;
  }

  function onHandPointerUp(e) {
    if (!handActive || e.pointerId !== handPointerId) return;
    if (handMoved) {
      e.preventDefault();
      e.stopPropagation();
    }
    endHandPan();
  }

  // Active Middle-Zoom state (unified PointerEvent: physical middle mouse button + Stylus Button 2!)
  let midActive = false;
  let midDragged = false;
  let midPointerId = -1;
  let midButtonMask = 4;
  let midSuppressContextMenuUntil = 0;
  let midOrigin = [0, 0];
  let midLastY = 0;

  function endMiddleZoom() {
    if (!midActive) return;
    const pid = midPointerId;
    midActive = false;
    midDragged = false;
    midPointerId = -1;
    unusedZoomFactor = 1.0;
    try { if (pid !== -1) container.releasePointerCapture(pid); } catch (_) { /* ignore */ }
    document.documentElement.classList.remove('doq-middle-zooming');
    document.dispatchEvent(new CustomEvent('doq:cursor-refresh'));
    window.removeEventListener('pointermove', onMiddleMove, true);
    window.removeEventListener('pointerup', onMiddleUp, true);
    window.removeEventListener('pointercancel', endMiddleZoom, true);
    window.removeEventListener('blur', endMiddleZoom);
  }

  function onMiddleMove(e) {
    if (!midActive) return;
    if (midPointerId !== -1 && e.pointerId !== midPointerId) return;
    const tipOnly = midButtonMask === 1; // The tip zooms for as long as a stylus button is held
    if ((e.buttons & midButtonMask) === 0 || (tipOnly && !isZoomButtonHeld())) {
      endMiddleZoom();
      if (tipOnly && spaceHeld && (e.buttons & 1) !== 0) startHandPan(e, true);
      return;
    }
    if (!midDragged) {
      if (Math.hypot(e.clientX - midOrigin[0], e.clientY - midOrigin[1]) < 4) return;
      midDragged = true;
      document.documentElement.classList.add('doq-middle-zooming');
      document.dispatchEvent(new CustomEvent('doq:cursor-refresh'));
    }
    e.preventDefault();
    e.stopPropagation();
    const dy = e.clientY - midLastY;
    midLastY = e.clientY;
    if (dy !== 0) {
      const factor = Math.exp(-dy * 0.0045);
      applyContinuousZoom(factor, midOrigin);
    }
  }

  function onMiddleUp(e) {
    if (!midActive) return;
    if (midPointerId !== -1 && e.pointerId !== midPointerId) return;
    if (midButtonMask === 2) {
      midSuppressContextMenuUntil = performance.now() + 350;
    }
    e.preventDefault();
    e.stopPropagation();
    endMiddleZoom();
  }

  function startMiddleZoom(e, buttonMask) {
    if (spaceHeld) spacePanned = true;
    stopKineticCoast();
    stopSmoothScroll();
    e.preventDefault();
    e.stopPropagation();
    midActive = true;
    midDragged = false;
    midPointerId = e.pointerId;
    midButtonMask = buttonMask;
    midOrigin = [e.clientX, e.clientY];
    midLastY = e.clientY;
    unusedZoomFactor = 1.0;
    document.documentElement.classList.add('doq-middle-zooming');
    document.dispatchEvent(new CustomEvent('doq:cursor-refresh'));
    try { container.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    window.addEventListener('pointermove', onMiddleMove, true);
    window.addEventListener('pointerup', onMiddleUp, true);
    window.addEventListener('pointercancel', endMiddleZoom, true);
    window.addEventListener('blur', endMiddleZoom);
  }

  document.addEventListener('contextmenu', (e) => {
    if (midActive || performance.now() < midSuppressContextMenuUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true });

  // Capture pointerdown on document -> fires BEFORE container & BEFORE doq-ink.js!
  document.addEventListener('pointerdown', (e) => {
    if (!container.contains(e.target)) return;
    stopKineticCoast();
    stopSmoothScroll();

    const isPen = e.pointerType === 'pen';
    if (isPen) lastPenTs = performance.now();
    else if (e.button === 2 && performance.now() - lastPenTs < PEN_IN_USE_MS) button2Held = true;

    // Middle mouse button (button===1) OR Stylus Button 2 (middle=1 or Huion factory right-click=2 on pen) -> Continuous Zoom!
    // A pen gets here when its tip touches, never while it hovers. Its pressure does not matter.
    const isStylusBtn2Zoom = isPen && e.button === 2;
    const isTipZoom = isPen && e.button === 0 && isZoomButtonHeld();
    if (e.button === 1 || isStylusBtn2Zoom || isTipZoom) {
      if (isInteractiveElement(e.target)) return;
      startMiddleZoom(e, isTipZoom ? 1 : isStylusBtn2Zoom ? 2 : 4);
      return;
    }

    if (e.button === 0) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isInteractiveElement(e.target)) return;
      if (!isInsideViewerClientArea(container, e.clientX, e.clientY)) return;

      if (handActive && e.pointerId !== handPointerId) {
        // A palm or second pointer must not take over a running pan
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const handToolPans =
        !e.shiftKey &&
        e.pointerType !== 'pen' && // Wacom / Huion stylus draws directly
        document.documentElement.getAttribute('data-doq-ink-active') !== 'true' &&
        window.PDFViewerApplication?.pdfCursorTools?.activeTool === 1;
      if (spaceHeld) spacePanned = true;
      else if (!handToolPans) return;
      startHandPan(e, !handToolPans);
    }
  }, { capture: true });

  // Expose nav bridge for Stylus Settings modal live readout
  window.__doqNavApi = {
    switchCursorToolAndExitInk: (toolIdx, msg) => {
      switchCursorToolAndExitInk(toolIdx, msg || '');
      document.dispatchEvent(new CustomEvent('doq:tool-changed'));
    },
    getActiveCursorTool: () => window.PDFViewerApplication?.pdfCursorTools?.activeTool ?? 1,
    isSpaceHeld: () => spaceHeld,
    setSpacePanned: (v) => { spacePanned = Boolean(v); },
    startChordZoom: (ev, mask) => startMiddleZoom(ev, mask),
    showToast: (msg, ms) => showHudToast(msg, ms),
  };

  document.addEventListener('pointermove', (e) => {
    if (spaceHeld && !spacePanned) {
      // Reaching for the page with Space down is the start of a pan, not a tap
      if (!spaceHoverStart) spaceHoverStart = [e.clientX, e.clientY];
      else if (Math.hypot(e.clientX - spaceHoverStart[0], e.clientY - spaceHoverStart[1]) > SPACE_TAP_SLOP_PX) spacePanned = true;
    }
    if (e.pointerType === 'pen') lastPenTs = performance.now();
  }, { capture: true });

  // --- F. Alt+Click: jump to the LaTeX source ---
  // LaTeX Workshop listens on each page for Ctrl+Click (or a double click). Alt+Click matches Alt+Enter,
  // the jump the other way, so it is passed on as the click that LaTeX Workshop expects.
  const JUMP_CLICK_SLOP_PX = 5;
  let pressedAt = null;
  document.addEventListener('pointerdown', (e) => { pressedAt = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    const page = e.isTrusted && e.button === 0 && container.contains(e.target) && e.target.closest?.('.pdfViewer .page');
    if (!page || !(e.altKey || e.ctrlKey || e.metaKey)) return;

    if (e.ctrlKey || e.metaKey) {
      // Links keep their own use of Ctrl+Click
      const link = e.target.closest('a[href]');
      if (link) link.addEventListener('click', (ev) => ev.stopPropagation(), { once: true });
      else e.stopImmediatePropagation();
      return;
    }
    // Without this the browser would download the target of a link
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.shiftKey) return;
    if (pressedAt && Math.hypot(e.clientX - pressedAt[0], e.clientY - pressedAt[1]) > JUMP_CLICK_SLOP_PX) return;
    page.dispatchEvent(new MouseEvent(page.ondblclick && !page.onclick ? 'dblclick' : 'click', {
      ctrlKey: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, cancelable: true, view: window,
    }));
  }, { capture: true });
  // The viewer passes keys on to the editor window, but not their release. After a jump to the editor, the release of
  // Alt would then open the menu bar there.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Alt') e.stopImmediatePropagation();
  }, { capture: true });

  // A press on the page gives the reader the keyboard focus. In the Hand mode of PDF.js the browser does not do that, because
  // the press is not passed on to it. The keys would still go to where the cursor was before, such as the text editor.
  window.addEventListener('pointerdown', () => {
    if (!document.hasFocus()) window.focus();
  }, { capture: true, passive: true });

  // Esc leaves full screen. F11 turns it on in the editor window, which has no key of its own to leave it: Esc gets there and
  // means nothing. A keybinding for Esc would also work while something in the reader needs the key, and only the reader knows
  // about that. So the reader reports it as a key combination that no keyboard has, for which the extension has keybindings:
  // with F19 the window is in full screen for sure, with F20 it may also be maximized, on a screen without a taskbar.
  // While the text editor has the focus, the extension has a keybinding for Esc itself.
  const pressedPointers = new Set();
  window.addEventListener('pointerdown', (e) => {
    if (e.isPrimary) pressedPointers.clear();
    pressedPointers.add(e.pointerId);
  }, { capture: true, passive: true });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => pressedPointers.delete(e.pointerId), { capture: true, passive: true });
  }
  window.addEventListener('blur', () => pressedPointers.clear());

  /** An open menu, dialog or search, or something that is being drawn or dragged */
  function hasOtherUseForEsc() {
    const app = window.PDFViewerApplication;
    return Boolean(
      pressedPointers.size || spaceHeld || button1Held || button2Held || window.__doqInkApi?.isDrawing() ||
      document.documentElement.getAttribute('data-doq-pen-popover-open') === 'true' ||
      document.querySelector('dialog[open], #doqThemePopover:not([hidden]), #doqStylusModal:not([hidden])') ||
      app?.findBar?.opened || app?.secondaryToolbar?.isOpen || app?.overlayManager?.active ||
      app?.pdfViewer?.isInPresentationMode || app?.pdfViewer?.annotationEditorMode > 0
    );
  }

  /** Sizes may be rounded if the screen is scaled */
  const coversScreen = () =>
    Math.abs(window.outerWidth - screen.width) <= 2 && Math.abs(window.outerHeight - screen.height) <= 2;

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
    if (window.parent === window || !coversScreen() || hasOtherUseForEsc()) return;
    if (isEditableTarget(e.target)) {
      e.target.blur(); // Such as the page number: the next Esc is for the window
      return;
    }
    const hasTaskbar = screen.availWidth < screen.width || screen.availHeight < screen.height;
    const [key, keyCode] = hasTaskbar ? ['F19', 130] : ['F20', 131];
    window.parent.postMessage({
      type: 'keyboard_event',
      event: { key, code: key, keyCode, ctrlKey: true, altKey: true, shiftKey: true },
    }, '*');
  }, { capture: true });

  // Prevent PDF.js's built-in GrabToPan (mousedown) from double-panning AND suppress middle auto-scroll
  document.addEventListener('mousedown', (e) => {
    if (!container.contains(e.target)) return;

    if (e.button === 1) {
      if (isInteractiveElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // The Hand of PDF.js would cover the page as soon as the pointer moves, and take the click from it
    if (e.button === 0 && e.altKey && !isInteractiveElement(e.target)) {
      e.stopPropagation();
      return;
    }

    // Block PDF.js built-in GrabToPan both during custom Hand pan AND during Ink drawing!
    if (
      e.button === 0 &&
      (handActive ||
        (document.documentElement.getAttribute('data-doq-ink-active') === 'true' &&
          !isInteractiveElement(e.target)))
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true });

  document.addEventListener('auxclick', (e) => {
    if (e.button === 1 && container.contains(e.target) && !isInteractiveElement(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true });

  // Debounced scrollbar check on scrollend only (ZERO layout reads during dragging!)
  container.addEventListener('scrollend', () => {
    if (!isInteracting) scheduleScrollbarContactCheck(60);
  }, { passive: true });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => scheduleScrollbarContactCheck(80));
    ro.observe(container);
  }
  window.addEventListener('resize', () => scheduleScrollbarContactCheck(80), { passive: true });
}

enableHighDpiRendering();
// Restore last theme synchronously BEFORE page 1 renders so page 1 bakes right on first draw!
let bootTheme = 'nord-light';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && THEMES[saved]) {
    bootTheme = saved;
  } else if (saved) {
    localStorage.setItem(STORAGE_KEY, bootTheme);
  }
} catch (_) { /* ignore */ }
applyThemeInstant(bootTheme, false);
document.documentElement.setAttribute('data-doq-sb-touching', 'false');

document.addEventListener('webviewerloaded', () => {
  enableHighDpiRendering();
  configurePdfJsOptions();
});

function onDomReady() {
  mountSvgColorFilters();
  mountToolbarUI();
  mountSeamlessScrollOption();
  mountDynamicSidebar();
  mountDragDropProtection();
  mountOkularUX();
  enhanceButtonTooltips();
  void syncWithIdeTheme(true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
} else {
  onDomReady();
}

window.addEventListener('focus', () => void syncWithIdeTheme(false));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void syncWithIdeTheme(false);
});
setInterval(() => {
  if (document.visibilityState === 'visible' && !isInteracting) void syncWithIdeTheme(false);
}, 3000);

let initialHandApplied = false;

(async function hookViewerEvents() {
  for (let i = 0; i < 80; i++) {
    if (window.PDFViewerApplication && window.PDFViewerApplication.initializedPromise) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const app = window.PDFViewerApplication;
  if (!app?.initializedPromise) return;
  await app.initializedPromise;
  enableHighDpiRendering();
  configurePdfJsOptions();
  mountToolbarUI();
  mountSeamlessScrollOption();
  mountDynamicSidebar();
  mountDragDropProtection();
  mountOkularUX();
  enhanceButtonTooltips();
  bakeAllUnbakedPageCanvases();
  setTimeout(enhanceButtonTooltips, 500);

  if (!initialHandApplied && app.pdfCursorTools) {
    try {
      app.pdfCursorTools.switchTool(1);
      initialHandApplied = true;
    } catch (_) { /* ignore */ }
  }

  const bus = app.eventBus;
  if (bus) {
    bus.on('pagesinit', () => {
      enableHighDpiRendering();
      configurePdfJsOptions();
      document.documentElement.setAttribute('data-doq-theme', activeTheme);
      updatePopoverState(activeTheme);
      if (!initialHandApplied && app.pdfCursorTools) {
        try {
          app.pdfCursorTools.switchTool(1);
          initialHandApplied = true;
        } catch (_) { /* ignore */ }
      }
      if (seamlessEnabled) {
        setSeamlessMode(true, false, false);
      }
      enhanceButtonTooltips();
      bakeAllUnbakedPageCanvases();
      scheduleScrollbarContactCheck(80);
      schedulePreRenderNeighbors();
    });
    bus.on('pagechanging', () => {
      if (!isInteracting) schedulePreRenderNeighbors();
    });
    bus.on('pagerendered', (evt) => {
      // Synchronously bake active theme into the freshly rendered GPU canvas BEFORE paint!
      if (!evt?.cssTransform) {
        const canvas = evt?.source?.canvas;
        if (canvas) {
          bakeThemeIntoCanvas(canvas, activeTheme);
        } else {
          bakeAllUnbakedPageCanvases();
        }
      }
      if (!isInteracting) schedulePreRenderNeighbors();
    });
    bus.on('scrollmodechanged', (evt) => {
      if (evt?.mode !== 0 && seamlessEnabled) {
        setSeamlessMode(false, true, false);
      }
      scheduleScrollbarContactCheck(80);
    });
    bus.on('spreadmodechanged', () => scheduleScrollbarContactCheck(80));
    bus.on('scalechanging', () => {
      cancelPreRenderNeighbors();
    });
    bus.on('scalechanged', () => {
      scheduleScrollbarContactCheck(120);
      schedulePreRenderNeighbors();
      document.dispatchEvent(new CustomEvent('doq:scale-changed'));
    });
    bus.on('sidebarviewchanged', () => {
      const sb = document.getElementById('viewsManager') || document.getElementById('sidebarContainer');
      updateSidebarLayoutMetrics(sb);
      scheduleScrollbarContactCheck(80);
    });
  }
  scheduleScrollbarContactCheck(80);
  schedulePreRenderNeighbors();
})();
