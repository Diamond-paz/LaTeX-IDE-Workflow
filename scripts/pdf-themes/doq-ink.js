/* ==========================================================================
   doq-ink.js — Ultra-Low-Latency GPU Canvas Wacom / Mouse PDF Ink Engine
   - Zero-lag O(1) incremental quadratic Bezier rendering onto a hardware-
     accelerated desynchronized live <canvas> (no SVG DOM rebuilding!)
   - Captures all sub-frame samples via pointerEvent.getCoalescedEvents()
     with velocity-adaptive smoothing (crisp mouse curves + Wacom precision)
   - True aspect-ratio isotropic strokes (zero 1:1.414 A4 nib distortion!)
   - Blocks PDF.js GrabToPan & native drag/selection during ink drawing so
     mouse & stylus strokes never jump or glitch
   - Decoupled zoom-adaptive Pen (1.2 / 2.2 / 3.6) and Highlighter brushes
     (Small 15 subscripts, Medium 24 body text, Large 38 headlines)
   - Reliable whole-stroke Eraser with the dashed hollow circle cursor
   - 100% opaque Pen; 36% translucent multi-color Highlighter with zero-seam
     live preview; Dark-mode adaptive Black <-> White for Pen & Highlighter
   - Hold Shift while drawing = straight line between start & end points
   - P / L / E open vertical menu focused on brushes; Arrow keys navigate
     Tools <-> Brushes <-> Colors <-> Actions; Esc/same key closes menu
   - Zero-stall debounced autosave (800 ms idle, zero sync serialization lag)
   ========================================================================== */

const INK_WS_PORT = 41937;
const SVG_NS = 'http://www.w3.org/2000/svg';
const AUTOSAVE_DEBOUNCE_MS = 800;
const DRAFT_SYNC_DEBOUNCE_MS = 250;

const INK_COLORS = [
  { id: 'yellow', hex: '#FFD43B', label: 'Sun Yellow' },
  { id: 'red',    hex: '#E03131', label: 'Crimson Red' },
  { id: 'blue',   hex: '#1971C2', label: 'Royal Blue' },
  { id: 'green',  hex: '#2F9E44', label: 'Emerald Green' },
  { id: 'amber',  hex: '#F08C00', label: 'Warm Amber' },
  { id: 'ink',    hex: '#1A1D23', label: 'Adaptive Black / White', adaptive: true },
];

// 3 Brush presets:
// - Pen stays ultra-crisp (1.2 / 2.2 / 3.6)
// - Highlighter covers subscripts (15), body text (24), headlines (38)
// - Eraser whole-stroke hit radius in screen pixels (10 / 16 / 24)
const BRUSH_PRESETS = [
  { id: 'micro',  penWidth: 1.2, hlWidth: 15, eraserRadiusPx: 10, label: 'Small' },
  { id: 'fine',   penWidth: 2.2, hlWidth: 24, eraserRadiusPx: 16, label: 'Medium' },
  { id: 'medium', penWidth: 3.6, hlWidth: 38, eraserRadiusPx: 24, label: 'Large' },
];

const BRUSH_STORAGE_KEY = 'doq-ink-brush-sizes-v1';

let inkModeActive = false;
let currentTool = 'pen'; // 'pen' | 'highlighter' | 'eraser'
let lastDrawTool = 'pen';
let penColorId = 'ink'; // Default pen color: Adaptive Black (exports crisp black)
let hlColorId = 'yellow'; // Default highlighter color: Yellow

// Independent persisted brush sizes for Pen, Highlighter, and Eraser!
const brushIdxByTool = { pen: 1, highlighter: 1, eraser: 1 };
try {
  const savedBrushes = JSON.parse(localStorage.getItem(BRUSH_STORAGE_KEY) || 'null');
  if (savedBrushes && typeof savedBrushes === 'object') {
    for (const k of ['pen', 'highlighter', 'eraser']) {
      const v = Number(savedBrushes[k]);
      if (Number.isInteger(v) && v >= 0 && v < BRUSH_PRESETS.length) {
        brushIdxByTool[k] = v;
      }
    }
  }
} catch (_) { /* ignore */ }

function activeBrushIdxFor(tool = getEffectiveDisplayTool()) {
  const key = (tool === 'highlighter' || tool === 'eraser') ? tool : 'pen';
  return brushIdxByTool[key] ?? 1;
}

function saveBrushSizes() {
  try {
    localStorage.setItem(BRUSH_STORAGE_KEY, JSON.stringify(brushIdxByTool));
  } catch (_) { /* ignore */ }
}

// A press shorter than this that erased nothing is a tap; pen buttons are slower than keys.
const ERASER_TAP_MS = 400;
let tempEraserState = null; // { source: 'key'|'stylus', prevInkActive, prevTool, keyDownTs, didErase }
let lastPointerType = 'mouse';
let lastPointerPos = null; // { x, y }
let cursorReticleEl = null;
let cursorReticleKey = '';

let hasUnsavedChanges = false;
let popoverOpen = false;
let popoverPinnedByKey = false;

/** @type {Record<number, Array<{id: string, origin?: string, tool: string, color: string, adaptiveInk?: boolean, width: number, widths?: Array<number>, opacity: number, points: Array<[number, number]>}>>} */
const strokesByPage = Object.create(null);
/** @type {Array<{kind: 'add', page: number, strokeId: string} | {kind: 'snapshot', page: number, prev: Array<object>}>} */
const undoStack = [];
const redoStack = [];
// Ink messages from the server that arrived mid-stroke, applied in order at pen-up
const pendingInkMessages = [];
let inkBaseRev = null; // file revision this viewer's ink is based on (null = not loaded)
let inkEditSeq = 0;    // counts local edits, so a save reply shows which edits it covers

let ws = null;
let wsConnecting = false;
let autoSaveTimer = null;
let draftSyncTimer = null;
let hasLoadedFromDisk = false;
let inkInitialized = false;

/** @type {Map<string, File>} */
const pendingDroppedFiles = new Map();
const cursorCache = new Map();

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary);
}

function toast(msg, ms = 900) {
  if (typeof globalThis.__doqShowToast === 'function') {
    globalThis.__doqShowToast(msg, ms);
  }
}

function isDarkThemeActive() {
  const t = document.documentElement.getAttribute('data-doq-theme') || '';
  return t === 'nord-dark' || t === 'midnight-dark' || t === 'inverted-bw';
}

function getColorInfo(id) {
  return INK_COLORS.find((c) => c.id === id) || INK_COLORS[INK_COLORS.length - 1];
}

function getEffectiveDisplayHex(colorInfo) {
  if (colorInfo.adaptive && isDarkThemeActive()) {
    return '#F1F5F9';
  }
  return colorInfo.hex;
}

function isAdaptiveBlackStroke(stroke) {
  if (stroke.adaptiveInk) return true;
  const c = (stroke.color || '').toLowerCase();
  return c === '#212529' || c === '#1a1d23' || c === '#000000';
}

function getStrokeRenderColor(stroke) {
  if (isAdaptiveBlackStroke(stroke) && isDarkThemeActive()) {
    return '#F1F5F9';
  }
  return stroke.color;
}

function activeColorId() {
  return currentTool === 'highlighter' ? hlColorId : penColorId;
}

function activePreset(tool = getEffectiveDisplayTool()) {
  return BRUSH_PRESETS[activeBrushIdxFor(tool)] || BRUSH_PRESETS[1];
}

function getCurrentScale() {
  const s = window.PDFViewerApplication?.pdfViewer?.currentScale || 1.0;
  return Math.max(0.45, Math.min(4.5, s));
}

function computeSafeCanvasSize(cssW, cssH) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const w = Math.max(1, cssW);
  const h = Math.max(1, cssH);
  let targetW = Math.ceil(w * dpr);
  let targetH = Math.ceil(h * dpr);

  // Preserve full HiDPI crispness across standard 100%-300% zoom; cap only extreme allocations
  const MAX_DIM = 8192;
  const MAX_PIXELS = 48000000;
  const dimScale = Math.min(1, MAX_DIM / Math.max(targetW, targetH));
  if (dimScale < 1) {
    targetW = Math.max(1, Math.floor(targetW * dimScale));
    targetH = Math.max(1, Math.floor(targetH * dimScale));
  }
  const pixels = targetW * targetH;
  if (pixels > MAX_PIXELS) {
    const pxScale = Math.sqrt(MAX_PIXELS / pixels);
    targetW = Math.max(1, Math.floor(targetW * pxScale));
    targetH = Math.max(1, Math.floor(targetH * pxScale));
  }

  return {
    targetW,
    targetH,
    scaleX: targetW / w,
    scaleY: targetH / h,
  };
}

function decodePdfFileUri() {
  try {
    const query = document.location.search.substring(1);
    for (const part of query.split('&')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).toLowerCase();
      if (key === 'file' || key === 'vsls') {
        const raw = part.slice(idx + 1).replace(/^pdf\.\./, '');
        const padded = raw + '='.repeat((4 - (raw.length % 4)) % 4);
        const b64 = padded.replace(/-/g, '+').replace(/_/g, '/');
        return decodeURIComponent(window.atob(b64));
      }
    }
  } catch (_) { /* ignore */ }
  return null;
}

const PDF_URI = decodePdfFileUri();

function createSvgIcon(paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  for (const d of paths) {
    const el = document.createElementNS(SVG_NS, d.tag || 'path');
    for (const [k, v] of Object.entries(d)) {
      if (k !== 'tag') el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }
  return svg;
}

/* ==========================================================================
   Bulletproof Dual-Layer Dynamic Cursors (Zero Disappearing on Windows DPI & Stylus!)
   Layer 1: Offscreen-<canvas> PNG data-URI cursors (<= 32x32 px) — avoids
            Windows/Chromium Skia SVG stroke-dasharray & >32px DPI drop bugs.
   Layer 2: 0-ms GPU-composited floating SVG reticle (#doqInkCursorReticle) —
            renders true-to-scale Eraser hollow dashed circle (20/32/48 px) and
            Highlighter chisel bar (and stylus Pen tip dot) across both mouse
            and Windows Ink stylus hover/dragging!
   ========================================================================== */
function getEffectiveDisplayTool() {
  if (tempEraserState && tempEraserState.active) return 'eraser';
  return currentTool;
}

function buildPngCursor(drawFn, size, hotX, hotY) {
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return 'crosshair';
    drawFn(ctx, size);
    const pngUrl = c.toDataURL('image/png');
    return `url("${pngUrl}") ${hotX} ${hotY}, crosshair`;
  } catch (_) {
    return 'crosshair';
  }
}

function ensureCursorReticle() {
  if (cursorReticleEl && cursorReticleEl.isConnected) return cursorReticleEl;
  if (!document.body) return null;
  const el = document.createElement('div');
  el.id = 'doqInkCursorReticle';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  cursorReticleEl = el;
  return el;
}

function hideCursorReticle() {
  if (cursorReticleEl) {
    cursorReticleEl.style.display = 'none';
  }
}

function renderCursorReticleGraphics() {
  const el = ensureCursorReticle();
  if (!el) return;
  const tool = getEffectiveDisplayTool();
  const dark = isDarkThemeActive();
  const bIdx = activeBrushIdxFor(tool);
  const preset = activePreset(tool);

  if (tool === 'eraser') {
    const r = preset.eraserRadiusPx;
    const key = `eraser|${r}|${dark}`;
    if (cursorReticleKey === key) return;
    cursorReticleKey = key;
    const box = r * 2 + 8;
    const c = box / 2;
    const outerStroke = dark ? 'rgba(0,0,0,0.82)' : 'rgba(255,255,255,0.9)';
    const innerStroke = dark ? '#F1F5F9' : '#111111';
    el.style.width = `${box}px`;
    el.style.height = `${box}px`;
    el.style.marginLeft = `${-c}px`;
    el.style.marginTop = `${-c}px`;
    el.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}">` +
      `<circle cx="${c}" cy="${c}" r="${(r + 0.9).toFixed(1)}" fill="none" stroke="${outerStroke}" stroke-width="2.2"/>` +
      `<circle cx="${c}" cy="${c}" r="${r.toFixed(1)}" fill="none" stroke="${innerStroke}" stroke-width="1.6" stroke-dasharray="4 2.5"/>` +
      `<circle cx="${c}" cy="${c}" r="1.4" fill="${innerStroke}" stroke="${outerStroke}" stroke-width="0.7"/>` +
      `</svg>`;
  } else if (tool === 'highlighter') {
    const colHex = getEffectiveDisplayHex(getColorInfo(hlColorId));
    const key = `hl|${colHex}|${bIdx}|${dark}`;
    if (cursorReticleKey === key) return;
    cursorReticleKey = key;
    const barW = bIdx === 0 ? 5.5 : bIdx === 1 ? 7.5 : 10;
    const barH = bIdx === 0 ? 16 : bIdx === 1 ? 24 : 36;
    const boxW = Math.ceil(barW + 10);
    const boxH = Math.ceil(barH + 10);
    const x = (boxW - barW) / 2;
    const y = (boxH - barH) / 2;
    const outline = dark ? 'rgba(255,255,255,0.85)' : 'rgba(17,17,17,0.75)';
    el.style.width = `${boxW}px`;
    el.style.height = `${boxH}px`;
    el.style.marginLeft = `${-boxW / 2}px`;
    el.style.marginTop = `${-boxH / 2}px`;
    el.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${boxW}" height="${boxH}" viewBox="0 0 ${boxW} ${boxH}">` +
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${barH}" rx="2" fill="${colHex}" fill-opacity="0.72" stroke="${outline}" stroke-width="1.2"/>` +
      `</svg>`;
  } else {
    const colHex = getEffectiveDisplayHex(getColorInfo(penColorId));
    const key = `pen|${colHex}|${bIdx}|${dark}`;
    if (cursorReticleKey === key) return;
    cursorReticleKey = key;
    const diam = bIdx === 0 ? 5 : bIdx === 1 ? 7.2 : 10;
    const box = 20;
    const c = box / 2;
    const r = diam / 2;
    const ring = dark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.92)';
    el.style.width = `${box}px`;
    el.style.height = `${box}px`;
    el.style.marginLeft = `${-c}px`;
    el.style.marginTop = `${-c}px`;
    el.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}">` +
      `<circle cx="${c}" cy="${c}" r="${(r + 1.2).toFixed(1)}" fill="${ring}"/>` +
      `<circle cx="${c}" cy="${c}" r="${r.toFixed(1)}" fill="${colHex}"/>` +
      `</svg>`;
  }
}

function shouldShowReticleAtTarget(target) {
  const isTempEraser = Boolean(tempEraserState && tempEraserState.active);
  if (!inkModeActive && !isTempEraser) return false;
  const docEl = document.documentElement;
  if (
    docEl.getAttribute('data-doq-space-pan') === 'true' ||
    docEl.classList.contains('doq-space-panning') ||
    docEl.classList.contains('doq-hand-grabbing') ||
    docEl.classList.contains('doq-middle-zooming')
  ) {
    return false;
  }
  const tool = getEffectiveDisplayTool();
  // Always show true-to-scale GPU reticle for Eraser & Highlighter (mouse + stylus!),
  // and also for Pen whenever stylus is active (Windows Ink hides CSS cursors).
  if (tool === 'pen' && lastPointerType !== 'pen') return false;
  if (!target || typeof target.closest !== 'function') return Boolean(drawingState);
  if (isInteractiveUi(target)) return false;
  return Boolean(drawingState || target.closest('.pdfViewer .page'));
}

let lastAppliedCssCursor = '';
let pendingReticleX = 0;
let pendingReticleY = 0;
let pendingReticleTarget = null;
let reticleRafId = 0;

function flushCursorReticleFrame() {
  reticleRafId = 0;
  // During active strokes, keep reticle locked at pointer coordinates with ZERO DOM traversal!
  if (drawingState) {
    const el = ensureCursorReticle();
    if (!el) return;
    const tool = getEffectiveDisplayTool();
    if (tool === 'pen' && lastPointerType !== 'pen') {
      el.style.display = 'none';
      return;
    }
    el.style.transform = `translate3d(${pendingReticleX}px, ${pendingReticleY}px, 0)`;
    if (el.style.display !== 'block') {
      renderCursorReticleGraphics();
      el.style.display = 'block';
    }
    return;
  }
  if (!shouldShowReticleAtTarget(pendingReticleTarget)) {
    hideCursorReticle();
    return;
  }
  renderCursorReticleGraphics();
  const el = ensureCursorReticle();
  if (!el) return;
  el.style.transform = `translate3d(${pendingReticleX}px, ${pendingReticleY}px, 0)`;
  if (el.style.display !== 'block') {
    el.style.display = 'block';
  }
}

function positionCursorReticle(clientX, clientY, target) {
  lastPointerPos = { x: clientX, y: clientY };
  pendingReticleX = clientX;
  pendingReticleY = clientY;
  pendingReticleTarget = target;
  if (!reticleRafId) {
    reticleRafId = requestAnimationFrame(flushCursorReticleFrame);
  }
}

function refreshReticleVisibilityNow() {
  if (drawingState) {
    // Avoid elementFromPoint() forced reflow mid-stroke
    if (lastPointerPos) {
      pendingReticleX = lastPointerPos.x;
      pendingReticleY = lastPointerPos.y;
      if (!reticleRafId) {
        reticleRafId = requestAnimationFrame(flushCursorReticleFrame);
      }
    }
    return;
  }
  if (!lastPointerPos) {
    hideCursorReticle();
    return;
  }
  const elAt = document.elementFromPoint(lastPointerPos.x, lastPointerPos.y);
  pendingReticleX = lastPointerPos.x;
  pendingReticleY = lastPointerPos.y;
  pendingReticleTarget = elAt;
  if (!reticleRafId) {
    reticleRafId = requestAnimationFrame(flushCursorReticleFrame);
  }
}

function updateInkCursor() {
  const root = document.documentElement;
  const isTempEraser = Boolean(tempEraserState && tempEraserState.active);
  if (!inkModeActive && !isTempEraser) {
    if (lastAppliedCssCursor !== '') {
      root.style.removeProperty('--doq-ink-cursor');
      lastAppliedCssCursor = '';
    }
    hideCursorReticle();
    return;
  }

  const tool = getEffectiveDisplayTool();
  const dark = isDarkThemeActive();
  const bIdx = activeBrushIdxFor(tool);
  let cacheKey = '';
  let cssVal = '';

  if (tool === 'eraser' || tool === 'highlighter') {
    // Crisp minimal 12x12 center-pip PNG cursor (strictly <= 32px so Windows DPI never
    // drops it) paired with the true-to-scale GPU #doqInkCursorReticle -> zero ghosting!
    cacheKey = `pip|${dark}`;
    cssVal = cursorCache.get(cacheKey);
    if (!cssVal) {
      cssVal = buildPngCursor((ctx, size) => {
        const c = size / 2;
        ctx.beginPath();
        ctx.arc(c, c, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.92)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(c, c, 1.3, 0, Math.PI * 2);
        ctx.fillStyle = dark ? '#F1F5F9' : '#111111';
        ctx.fill();
      }, 12, 6, 6);
      cursorCache.set(cacheKey, cssVal);
    }
  } else {
    const colHex = getEffectiveDisplayHex(getColorInfo(penColorId));
    cacheKey = `pen-png|${colHex}|${bIdx}|${dark}`;
    cssVal = cursorCache.get(cacheKey);
    if (!cssVal) {
      const diam = bIdx === 0 ? 4.8 : bIdx === 1 ? 7.0 : 9.8;
      const size = 20;
      const c = size / 2;
      const r = diam / 2;
      cssVal = buildPngCursor((ctx) => {
        ctx.beginPath();
        ctx.arc(c, c, r + 1.2, 0, Math.PI * 2);
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.78)' : 'rgba(255,255,255,0.92)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(c, c, r, 0, Math.PI * 2);
        ctx.fillStyle = colHex;
        ctx.fill();
      }, size, c, c);
      cursorCache.set(cacheKey, cssVal);
    }
  }

  if (cssVal !== lastAppliedCssCursor) {
    root.style.setProperty('--doq-ink-cursor', cssVal);
    lastAppliedCssCursor = cssVal;
  }
  renderCursorReticleGraphics();
  refreshReticleVisibilityNow();
}

/* ==========================================================================
   Unsaved Indicator (Red Dot Only While Pending 800 ms Autosave)
   ========================================================================== */
function applyIncomingStrokesByPage(incomingMap, markDirty) {
  const prevPages = new Set(Object.keys(strokesByPage).map(Number));
  for (const p of prevPages) delete strokesByPage[p];
  for (const [pStr, list] of Object.entries(incomingMap || {})) {
    const pNum = Number(pStr);
    if (!Number.isFinite(pNum) || pNum < 1 || !Array.isArray(list) || list.length === 0) continue;
    strokesByPage[pNum] = list;
    prevPages.add(pNum);
  }
  for (const pNum of prevPages) {
    renderPageInkLayer(pNum);
  }
  setUnsavedState(Boolean(markDirty));
}

/**
 * Show ink sent by the server. Without unsaved changes it replaces everything.
 * Otherwise this viewer's own strokes stay, because they can be newer than the
 * message, and only ink it did not have yet is added.
 */
function applyServerInk(msg) {
  let next = msg.strokesByPage;
  if (hasUnsavedChanges) {
    const added = msg.addedReaderIds && new Set(msg.addedReaderIds);
    next = Object.create(null);
    for (const p of new Set([...Object.keys(msg.strokesByPage), ...Object.keys(strokesByPage)])) {
      const local = (strokesByPage[p] || []).filter((s) => s.origin !== 'zournal');
      const localIds = new Set(local.map((s) => s.id));
      const incoming = (msg.strokesByPage[p] || []).filter((s) => (
        s.origin === 'zournal' || (!localIds.has(s.id) && (!added || added.has(s.id)))));
      if (incoming.length || local.length) next[p] = [...incoming, ...local];
    }
  }
  applyIncomingStrokesByPage(next, hasUnsavedChanges || Boolean(msg.isDirtyDraft));
}

function handleInkMessage(msg) {
  if (drawingState) {
    pendingInkMessages.push(msg);
    return;
  }
  if (msg.type === 'saved_ink') {
    // A stroke drawn while the save was running is still unsaved.
    if (msg.editSeq === undefined || msg.editSeq === inkEditSeq) setUnsavedState(false);
    if (msg.exportedFile) toast(`Saved ${msg.exportedFile}`, 1200);
    if (msg.refresh) applyServerInk(msg);
  } else {
    applyServerInk(msg);
  }
  inkBaseRev = msg.revHash;
}

function applyPendingInkMessages() {
  for (const msg of pendingInkMessages.splice(0)) handleInkMessage(msg);
}

function setUnsavedState(dirty) {
  hasUnsavedChanges = Boolean(dirty);
  const btn = document.getElementById('doqPenButton');
  if (btn) {
    btn.classList.toggle('has-unsaved', hasUnsavedChanges);
  }
}

/* ==========================================================================
   Loopback WebSocket Bridge + Zero-Stall Debounced Autosave
   ========================================================================== */
function ensureWebSocket(onOpenCb) {
  if (!PDF_URI) return;
  if (ws && ws.readyState === WebSocket.OPEN) {
    if (onOpenCb) onOpenCb(ws);
    return;
  }
  if (wsConnecting) {
    if (onOpenCb) {
      const wait = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          clearInterval(wait);
          onOpenCb(ws);
        } else if (!wsConnecting) {
          clearInterval(wait);
        }
      }, 60);
    }
    return;
  }
  wsConnecting = true;
  try {
    const sock = new WebSocket(`ws://127.0.0.1:${INK_WS_PORT}`);
    ws = sock;
    sock.addEventListener('open', () => {
      wsConnecting = false;
      if (!hasLoadedFromDisk) {
        hasLoadedFromDisk = true;
        sock.send(JSON.stringify({ type: 'load_ink', pdfUri: PDF_URI }));
      }
      if (onOpenCb) onOpenCb(sock);
    });
    sock.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (['loaded_ink', 'external_ink_updated', 'saved_ink'].includes(msg.type) && msg.strokesByPage) {
          handleInkMessage(msg);
        } else if (msg.type === 'opened_in_zournal') {
          toast('Focused in Zournal++', 1000);
        } else if (msg.type === 'opened_pdf') {
          pendingDroppedFiles.clear();
          toast(`Opened ${msg.name}`, 1100);
        } else if (msg.type === 'need_pdf_bytes' && msg.name) {
          const file = pendingDroppedFiles.get(msg.name) || Array.from(pendingDroppedFiles.values())[0];
          if (file && file.size <= 35 * 1024 * 1024) {
            file.arrayBuffer().then((buf) => {
              const base64 = arrayBufferToBase64(buf);
              ensureWebSocket((s) => {
                s.send(JSON.stringify({ type: 'open_pdf_bytes', name: file.name, base64 }));
              });
            }).catch(() => {
              toast('Could not read dropped PDF', 1500);
            });
          } else {
            toast('Dropped PDF is too large (>35 MB) for direct stream', 1800);
          }
        } else if (msg.type === 'error') {
          toast(msg.message || 'Ink action failed', 2000);
        }
      } catch (_) { /* ignore */ }
    });
    sock.addEventListener('close', () => {
      wsConnecting = false;
      if (ws === sock) ws = null;
    });
    sock.addEventListener('error', () => {
      wsConnecting = false;
    });
  } catch (_) {
    wsConnecting = false;
  }
}

function saveInkMessage(notify) {
  return JSON.stringify({
    type: 'save_ink',
    pdfUri: PDF_URI,
    strokesByPage,
    baseRev: inkBaseRev,
    editSeq: inkEditSeq,
    exportPdf: true,
    notify,
  });
}

function scheduleAutoSave() {
  inkEditSeq++;
  setUnsavedState(true);
  if (draftSyncTimer) clearTimeout(draftSyncTimer);
  if (autoSaveTimer) clearTimeout(autoSaveTimer);

  // Debounce RAM draft sync so rapid handwriting NEVER stalls on JSON.stringify!
  draftSyncTimer = setTimeout(() => {
    draftSyncTimer = null;
    if (PDF_URI && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'sync_draft', pdfUri: PDF_URI, strokesByPage, baseRev: inkBaseRev, dirty: true }));
    }
  }, DRAFT_SYNC_DEBOUNCE_MS);

  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    saveInkToDisk(false);
  }, AUTOSAVE_DEBOUNCE_MS);
}

function saveInkToDisk(notifyUser = true) {
  if (draftSyncTimer) {
    clearTimeout(draftSyncTimer);
    draftSyncTimer = null;
  }
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (!PDF_URI) {
    if (notifyUser) toast('Cannot determine PDF path');
    return;
  }
  ensureWebSocket((sock) => sock.send(saveInkMessage(notifyUser)));
}

/* ==========================================================================
   Per-Page HiDPI GPU Canvas Ink Rendering (Isotropic, Zero SVG Lag!)
   - Separate lazy canvases for Highlighter (multiply/screen) & Pen (opaque)
   - Live drawing uses a dedicated desynchronized <canvas> with O(1) segment
     drawing so existing strokes are NEVER redrawn while writing!
   ========================================================================== */
function findPageDiv(pageNum) {
  return document.querySelector(`.pdfViewer .page[data-page-number="${pageNum}"]`);
}

function getPageCssSize(pageDiv) {
  const w = pageDiv.clientWidth || pageDiv.getBoundingClientRect().width;
  const h = pageDiv.clientHeight || pageDiv.getBoundingClientRect().height;
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

function ensureCommittedCanvas(pageDiv, pageNum, kind) {
  const cls = kind === 'highlighter' ? 'doq-ink-hl-canvas' : 'doq-ink-pen-canvas';
  let canvas = pageDiv.querySelector(`:scope > canvas.${cls}`);
  const { w, h } = getPageCssSize(pageDiv);
  const { targetW, targetH, scaleX, scaleY } = computeSafeCanvasSize(w, h);

  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = `doq-ink-canvas ${cls}`;
    canvas.dataset.pageNumber = String(pageNum);
    canvas.width = targetW;
    canvas.height = targetH;
    pageDiv.appendChild(canvas);
    return { canvas, resized: true, w, h, scaleX, scaleY };
  }

  let resized = false;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
    resized = true;
  }
  return { canvas, resized, w, h, scaleX, scaleY };
}

function drawVectorStrokeOnCtx(ctx, stroke, pageW, pageH) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  const isHl = stroke.tool === 'highlighter';
  const color = getStrokeRenderColor(stroke);
  const lw = Math.max(0.6, ((Number(stroke.width) || 2.2) / 1000) * pageW);
  const alpha = isHl ? (stroke.opacity ?? 0.36) : 1.0;

  const sx = (nx) => (nx / 1000) * pageW;
  const sy = (ny) => (ny / 1000) * pageH;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(sx(pts[0][0]), sy(pts[0][1]), lw * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Per-segment variable-width rendering for opaque pressure-sensitive Pen strokes!
  // Highlighters stay as a single unified translucent path to avoid overlapping joint dots.
  if (!isHl && Array.isArray(stroke.widths) && stroke.widths.length >= 2 && pts.length >= 2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const wNorm = stroke.widths[Math.min(i, stroke.widths.length - 1)] || stroke.width || 2.2;
      ctx.lineWidth = Math.max(0.45, (Number(wNorm) / 1000) * pageW);
      const ax = sx(pts[i][0]);
      const ay = sy(pts[i][1]);
      const bx = sx(pts[i + 1][0]);
      const by = sy(pts[i + 1][1]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const x0 = sx(pts[0][0]);
  const y0 = sy(pts[0][1]);
  ctx.moveTo(x0, y0);
  if (pts.length === 2) {
    ctx.lineTo(sx(pts[1][0]), sy(pts[1][1]));
  } else {
    // Pixel-for-pixel match with incremental live quadratic midpoint segments (zero pop on pointerup!)
    const x1Init = sx(pts[1][0]);
    const y1Init = sy(pts[1][1]);
    ctx.lineTo((x0 + x1Init) * 0.5, (y0 + y1Init) * 0.5);
    for (let i = 1; i < pts.length - 1; i++) {
      const xi = sx(pts[i][0]);
      const yi = sy(pts[i][1]);
      const mx = (xi + sx(pts[i + 1][0])) * 0.5;
      const my = (yi + sy(pts[i + 1][1])) * 0.5;
      ctx.quadraticCurveTo(xi, yi, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(sx(last[0]), sy(last[1]));
  }
  ctx.stroke();
  ctx.restore();
}

function renderPageInkLayer(pageNum) {
  const pageDiv = findPageDiv(pageNum);
  if (!pageDiv) return;
  const list = strokesByPage[pageNum];
  const oldHl = pageDiv.querySelector(':scope > canvas.doq-ink-hl-canvas');
  const oldPen = pageDiv.querySelector(':scope > canvas.doq-ink-pen-canvas');

  if (!list || list.length === 0) {
    if (oldHl) oldHl.remove();
    if (oldPen) oldPen.remove();
    return;
  }

  const hlStrokes = [];
  const penStrokes = [];
  for (const s of list) {
    if (s.tool === 'highlighter') hlStrokes.push(s);
    else penStrokes.push(s);
  }

  if (hlStrokes.length === 0) {
    if (oldHl) oldHl.remove();
  } else {
    const { canvas, w, h, scaleX, scaleY } = ensureCommittedCanvas(pageDiv, pageNum, 'highlighter');
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const s of hlStrokes) drawVectorStrokeOnCtx(ctx, s, w, h);
    }
  }

  if (penStrokes.length === 0) {
    if (oldPen) oldPen.remove();
  } else {
    const { canvas, w, h, scaleX, scaleY } = ensureCommittedCanvas(pageDiv, pageNum, 'pen');
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const s of penStrokes) drawVectorStrokeOnCtx(ctx, s, w, h);
    }
  }
}

function appendStrokeToCommittedCanvas(pageDiv, pageNum, stroke) {
  const kind = stroke.tool === 'highlighter' ? 'highlighter' : 'pen';
  const { canvas, resized, w, h, scaleX, scaleY } = ensureCommittedCanvas(pageDiv, pageNum, kind);
  if (resized) {
    renderPageInkLayer(pageNum);
    return;
  }
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  drawVectorStrokeOnCtx(ctx, stroke, w, h);
}

let pooledLiveCanvas = null;
let pooledLiveCtx = null;

function releasePooledLiveCanvas() {
  if (pooledLiveCanvas && pooledLiveCanvas.parentNode) {
    pooledLiveCanvas.remove();
  }
  pooledLiveCanvas = null;
  pooledLiveCtx = null;
}

function getPooledLiveCanvas(pageDiv, pageW, pageH, isHl) {
  const { targetW, targetH, scaleX, scaleY } = computeSafeCanvasSize(pageW, pageH);
  if (!pooledLiveCanvas) {
    pooledLiveCanvas = document.createElement('canvas');
  }
  pooledLiveCanvas.className = isHl ? 'doq-ink-live is-hl' : 'doq-ink-live';
  if (pooledLiveCanvas.parentNode !== pageDiv) {
    pageDiv.appendChild(pooledLiveCanvas);
  }
  if (pooledLiveCanvas.width !== targetW || pooledLiveCanvas.height !== targetH) {
    pooledLiveCanvas.width = targetW;
    pooledLiveCanvas.height = targetH;
    pooledLiveCtx = pooledLiveCanvas.getContext('2d', { alpha: true });
  } else if (!pooledLiveCtx) {
    pooledLiveCtx = pooledLiveCanvas.getContext('2d', { alpha: true });
  }
  if (pooledLiveCtx) {
    pooledLiveCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    pooledLiveCtx.clearRect(0, 0, pageW, pageH);
  }
  return { canvas: pooledLiveCanvas, ctx: pooledLiveCtx };
}

function redrawAllVisibleInkPages() {
  if (!drawingState) {
    releasePooledLiveCanvas();
  }
  for (const pStr of Object.keys(strokesByPage)) {
    const pNum = Number(pStr);
    if (strokesByPage[pNum]?.length) {
      renderPageInkLayer(pNum);
    }
  }
}

/* ==========================================================================
   Whole-Stroke Eraser (Fast, Reliable, Densifies Shift Straight Lines)
   ========================================================================== */
function densifyPoints(pts, maxStep = 3.5) {
  if (!pts || pts.length < 2) return pts ? pts.slice() : [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist > maxStep) {
      const steps = Math.ceil(dist / maxStep);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    out.push(b);
  }
  return out;
}

function eraseAtPoint(pageNum, nx, ny, pagePixelWidth, pagePixelHeight) {
  const list = strokesByPage[pageNum];
  if (!list || list.length === 0) return false;

  const radiusPx = activePreset().eraserRadiusPx;
  const rx = (radiusPx / Math.max(100, pagePixelWidth)) * 1000;
  const ry = (radiusPx / Math.max(100, pagePixelHeight)) * 1000;
  const isInside = (px, py) => {
    const dx = (px - nx) / rx;
    const dy = (py - ny) / ry;
    return dx * dx + dy * dy <= 1.0;
  };

  let removed = false;
  let skippedZournal = false;
  const step = Math.max(2.5, Math.min(rx, ry) * 0.6);
  for (let i = list.length - 1; i >= 0; i--) {
    const pts = densifyPoints(list[i].points, step);
    let hit = false;
    for (let j = 0; j < pts.length; j++) {
      if (isInside(pts[j][0], pts[j][1])) {
        hit = true;
        break;
      }
    }
    if (hit) {
      if (list[i].origin === 'zournal') {
        skippedZournal = true;
        continue;
      }
      list.splice(i, 1);
      removed = true;
    }
  }
  if (!removed && skippedZournal) {
    toast('Zournal++ stroke — edit in Zournal++', 900);
  }
  if (removed) {
    if (list.length === 0) delete strokesByPage[pageNum];
    renderPageInkLayer(pageNum);
    scheduleAutoSave();
  }
  return removed;
}

/* ==========================================================================
   Active Low-Latency Drawing Pipeline (Mouse + Wacom / Touchpad Ready!)
   - Uses getCoalescedEvents() for crisp high-frequency curve capture
   - Velocity-adaptive exponential smoothing (smooth slow curves, zero lag fast!)
   - O(1) incremental Bezier drawing on desynchronized live <canvas>
   ========================================================================== */
let drawingState = null;

function cloneStrokesArray(list) {
  return (list || []).map((s) => ({ ...s, points: s.points.map((p) => [p[0], p[1]]) }));
}

function isInteractiveUi(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(
    target.closest(
      'a[href], input, textarea, button, select, option, #toolbarContainer, #secondaryToolbar, #sidebarContainer, #viewsManager, #doqPenPopover'
    )
  );
}

function attachDrawingListeners() {
  const container = document.getElementById('viewerContainer');
  if (!container) return;

  // Defense-in-depth: block native drag, selection & PDF.js GrabToPan during Ink Mode!
  const blockNativeInInk = (e) => {
    if (!inkModeActive) return;
    if (document.documentElement.getAttribute('data-doq-space-pan') === 'true') return;
    if (!container.contains(e.target) || isInteractiveUi(e.target)) return;
    if (e.type === 'mousedown' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('mousedown', blockNativeInInk, { capture: true });
  document.addEventListener('dragstart', blockNativeInInk, { capture: true });
  document.addEventListener('selectstart', blockNativeInInk, { capture: true });

  // Live GPU reticle + Stylus Button 1 (tail/barrel eraser) hover tracker
  window.addEventListener('pointermove', (e) => {
    lastPointerType = e.pointerType || 'mouse';
    if (e.pointerType === 'pen') {
      const stylusEraserHeld = Boolean((e.buttons & 32) !== 0);
      if (stylusEraserHeld && (!tempEraserState || !tempEraserState.active)) {
        beginTempEraser('stylus');
      } else if (!stylusEraserHeld && tempEraserState && tempEraserState.active && tempEraserState.source === 'stylus' && !drawingState) {
        endTempEraser('stylus');
      }
    }
    positionCursorReticle(e.clientX, e.clientY, e.target);
  }, { capture: true, passive: true });

  document.addEventListener('pointerleave', (e) => {
    hideCursorReticle();
    // A pen lifted out of range sends no further move that could end its eraser
    if (e.pointerType === 'pen' && !drawingState) endTempEraser('stylus');
  }, { passive: true });
  window.addEventListener('blur', () => {
    hideCursorReticle();
    if (tempEraserState && tempEraserState.active) {
      endTempEraser(tempEraserState.source, true);
    }
  });

  container.addEventListener('pointerdown', (e) => {
    lastPointerType = e.pointerType || 'mouse';
    // Spacebar hold or middle/stylus-2 zoom temporarily overrides ink — never draw!
    if (document.documentElement.getAttribute('data-doq-space-pan') === 'true') return;
    if (document.documentElement.classList.contains('doq-middle-zooming')) return;

    const isStylus = e.pointerType === 'pen';
    // Stylus Button 2 (middle click button===1, or Huion factory right-click button===2 on pen) -> zoom handled in doq-themes.js!
    if (e.button === 1 || (isStylus && e.button === 2)) return;

    const isTempEraser = Boolean(tempEraserState && tempEraserState.active);
    const isNativeStylusEraser = isStylus && ((e.buttons & 32) !== 0 || e.button === 5);
    if (!inkModeActive && !isStylus && !isTempEraser) return;
    if (e.button !== 0 && !isStylus && !isTempEraser) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const pageDiv = e.target?.closest?.('.pdfViewer .page');
    if (!pageDiv) return;
    const pageNum = Number(pageDiv.getAttribute('data-page-number'));
    if (!pageNum) return;

    if (popoverOpen) closePenPopoverAndFocusDoc();
    if (isNativeStylusEraser && (!tempEraserState || !tempEraserState.active)) {
      beginTempEraser('stylus');
    } else if (isStylus && !inkModeActive && !isTempEraser) {
      enterInkMode(currentTool, false, false);
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    const rect = pageDiv.getBoundingClientRect();
    const pageW = Math.max(1, rect.width);
    const pageH = Math.max(1, rect.height);
    const px = Math.max(0, Math.min(pageW, e.clientX - rect.left));
    const py = Math.max(0, Math.min(pageH, e.clientY - rect.top));
    const nx = Number(((px / pageW) * 1000).toFixed(2));
    const ny = Number(((py / pageH) * 1000).toFixed(2));

    const effectiveTool = (isNativeStylusEraser || (tempEraserState && tempEraserState.active)) ? 'eraser' : currentTool;

    if (effectiveTool === 'eraser') {
      if (tempEraserState && tempEraserState.active) tempEraserState.didErase = true;
      const beforeSnap = cloneStrokesArray(strokesByPage[pageNum]);
      const didErase = eraseAtPoint(pageNum, nx, ny, pageW, pageH);
      drawingState = {
        mode: 'eraser',
        pointerId: e.pointerId,
        pageNum,
        pageDiv,
        rect,
        pageW,
        pageH,
        beforeSnap,
        erasedAny: didErase,
      };
      positionCursorReticle(e.clientX, e.clientY, pageDiv);
      try { pageDiv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }

    const isHl = effectiveTool === 'highlighter';
    const colInfo = getColorInfo(isHl ? hlColorId : penColorId);
    const preset = activePreset();
    const scale = getCurrentScale();
    const pressure = (isStylus && e.pressure > 0) ? (0.68 + e.pressure * 0.64) : 1.0;

    // Zoom-adaptive width in normalized 1/1000-of-page-width units (matches pdf-lib export!)
    const baseWidth = isHl
      ? preset.hlWidth / scale
      : (preset.penWidth * pressure) / scale;
    const normWidth = Number(Math.max(0.35, baseWidth).toFixed(2));
    const liveLineW = Math.max(0.6, (normWidth / 1000) * pageW);
    const renderColor = getEffectiveDisplayHex(colInfo);

    // Zero-allocation pooled GPU live canvas!
    const { canvas: liveCanvas, ctx: liveCtx } = getPooledLiveCanvas(pageDiv, pageW, pageH, isHl);
    if (liveCtx) {
      liveCtx.strokeStyle = renderColor;
      liveCtx.fillStyle = renderColor;
      liveCtx.lineWidth = liveLineW;
      liveCtx.lineCap = 'round';
      liveCtx.lineJoin = 'round';
      // Instant 0-ms touch feedback dot!
      liveCtx.beginPath();
      liveCtx.arc(px, py, liveLineW * 0.5, 0, Math.PI * 2);
      liveCtx.fill();
    }

    const stroke = {
      id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      origin: 'pdf-reader',
      tool: effectiveTool,
      color: colInfo.hex,
      adaptiveInk: Boolean(colInfo.adaptive),
      width: normWidth,
      opacity: isHl ? 0.36 : 1.0,
      points: [[nx, ny]],
    };

    drawingState = {
      mode: 'draw',
      pointerId: e.pointerId,
      isStylus,
      isHl,
      pageNum,
      pageDiv,
      rect,
      pageW,
      pageH,
      liveCanvas,
      liveCtx,
      liveLineW,
      renderColor,
      stroke,
      startPx: [px, py],
      startNorm: [nx, ny],
      lastRawX: px,
      lastRawY: py,
      lastSmoothX: px,
      lastSmoothY: py,
      lastMidX: px,
      lastMidY: py,
      isShiftLine: false,
    };
    try { pageDiv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }, { capture: true });

  window.addEventListener('pointermove', (e) => {
    if (!drawingState || e.pointerId !== drawingState.pointerId) return;
    e.preventDefault();

    const st = drawingState;
    const { rect, pageW, pageH, pageNum } = st;

    if (st.mode === 'eraser') {
      const events = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : null;
      const samples = (events && events.length > 0) ? events : [e];
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const px = Math.max(0, Math.min(pageW, s.clientX - rect.left));
        const py = Math.max(0, Math.min(pageH, s.clientY - rect.top));
        const nx = (px / pageW) * 1000;
        const ny = (py / pageH) * 1000;
        if (eraseAtPoint(pageNum, nx, ny, pageW, pageH)) {
          st.erasedAny = true;
        }
      }
      return;
    }

    const ctx = st.liveCtx;
    if (!ctx) return;

    // Holding Shift -> crisp straight line between start & current pointer
    if (e.shiftKey) {
      const px = Math.max(0, Math.min(pageW, e.clientX - rect.left));
      const py = Math.max(0, Math.min(pageH, e.clientY - rect.top));
      const nx = Number(((px / pageW) * 1000).toFixed(2));
      const ny = Number(((py / pageH) * 1000).toFixed(2));
      st.isShiftLine = true;
      st.stroke.points = [st.startNorm, [nx, ny]];
      st.lastRawX = px;
      st.lastRawY = py;
      st.lastSmoothX = px;
      st.lastSmoothY = py;
      st.lastMidX = px;
      st.lastMidY = py;

      ctx.clearRect(0, 0, pageW, pageH);
      ctx.beginPath();
      ctx.moveTo(st.startPx[0], st.startPx[1]);
      ctx.lineTo(px, py);
      ctx.stroke();
      return;
    }

    // If user just released Shift mid-stroke, resume freehand smoothly from current endpoint
    if (st.isShiftLine) {
      st.isShiftLine = false;
    }

    // Process ALL sub-frame coalesced events for razor-sharp, lag-free handwriting!
    const events = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : null;
    const samples = (events && events.length > 0) ? events : [e];

    const minDistPx = st.isStylus ? 0.35 : 0.75;
    const minAlpha = st.isStylus ? 0.84 : 0.55;
    const maxAlpha = st.isStylus ? 0.98 : 0.90;
    const pts = st.stroke.points;

    ctx.beginPath();
    let drewAny = false;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const rawX = Math.max(0, Math.min(pageW, s.clientX - rect.left));
      const rawY = Math.max(0, Math.min(pageH, s.clientY - rect.top));
      const dist = Math.hypot(rawX - st.lastRawX, rawY - st.lastRawY);
      if (dist < minDistPx) continue;

      const speedNorm = Math.min(1, dist / (st.isStylus ? 8 : 12));
      const alpha = minAlpha + (maxAlpha - minAlpha) * speedNorm;
      const sx = st.lastSmoothX + (rawX - st.lastSmoothX) * alpha;
      const sy = st.lastSmoothY + (rawY - st.lastSmoothY) * alpha;

      const prevX = st.lastSmoothX;
      const prevY = st.lastSmoothY;
      const nextMidX = (prevX + sx) * 0.5;
      const nextMidY = (prevY + sy) * 0.5;

      ctx.moveTo(st.lastMidX, st.lastMidY);
      ctx.quadraticCurveTo(prevX, prevY, nextMidX, nextMidY);
      drewAny = true;

      st.lastRawX = rawX;
      st.lastRawY = rawY;
      st.lastSmoothX = sx;
      st.lastSmoothY = sy;
      st.lastMidX = nextMidX;
      st.lastMidY = nextMidY;

      pts.push([
        Number(((sx / pageW) * 1000).toFixed(2)),
        Number(((sy / pageH) * 1000).toFixed(2)),
      ]);
    }

    if (drewAny) {
      ctx.stroke();
    }
  }, { capture: true });

  const finishStroke = (e) => {
    if (!drawingState || e.pointerId !== drawingState.pointerId) return;
    const st = drawingState;
    drawingState = null;

    try { st.pageDiv.releasePointerCapture(st.pointerId); } catch (_) { /* ignore */ }

    if (st.mode === 'eraser') {
      if (st.erasedAny) {
        undoStack.push({ kind: 'snapshot', page: st.pageNum, prev: st.beforeSnap });
        if (undoStack.length > 100) undoStack.shift();
      }
      if (tempEraserState && tempEraserState.active && tempEraserState.source === 'stylus' && (e.buttons & 32) === 0) {
        endTempEraser('stylus');
      }
      applyPendingInkMessages();
      return;
    }

    // Complete the final half-segment to the exact pen-lift point for crisp endings
    if (!st.isShiftLine && st.stroke.points.length >= 2) {
      const endNormX = Number(((st.lastRawX / st.pageW) * 1000).toFixed(2));
      const endNormY = Number(((st.lastRawY / st.pageH) * 1000).toFixed(2));
      const last = st.stroke.points[st.stroke.points.length - 1];
      if (Math.hypot(endNormX - last[0], endNormY - last[1]) > 0.15) {
        st.stroke.points.push([endNormX, endNormY]);
      }
    }

    if (!strokesByPage[st.pageNum]) strokesByPage[st.pageNum] = [];
    strokesByPage[st.pageNum].push(st.stroke);
    undoStack.push({ kind: 'add', page: st.pageNum, strokeId: st.stroke.id });
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0;

    // Commit O(1) directly to the page's persistent canvas, then simply clear pooled live canvas!
    appendStrokeToCommittedCanvas(st.pageDiv, st.pageNum, st.stroke);
    if (st.liveCtx) st.liveCtx.clearRect(0, 0, st.pageW, st.pageH);

    scheduleAutoSave();
    applyPendingInkMessages();
  };

  window.addEventListener('pointerup', finishStroke, { capture: true });
  window.addEventListener('pointercancel', finishStroke, { capture: true });
  window.addEventListener('blur', () => {
    if (!drawingState) return;
    const st = drawingState;
    drawingState = null;
    if (st.liveCtx) st.liveCtx.clearRect(0, 0, st.pageW, st.pageH);
    applyPendingInkMessages();
  });

  document.addEventListener('keydown', (e) => {
    if (!inkModeActive) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      if (undoStack.length === 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      undoLastStroke();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      if (redoStack.length === 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      redoLastStroke();
    }
  }, { capture: true });
}

function undoLastStroke() {
  const entry = undoStack.pop();
  if (!entry) return;
  if (entry.kind === 'snapshot') {
    const curSnap = cloneStrokesArray(strokesByPage[entry.page]);
    redoStack.push({ kind: 'snapshot', page: entry.page, prev: curSnap });
    if (!entry.prev || entry.prev.length === 0) delete strokesByPage[entry.page];
    else strokesByPage[entry.page] = entry.prev;
    renderPageInkLayer(entry.page);
    scheduleAutoSave();
    toast('Undo erase', 600);
    return;
  }
  const list = strokesByPage[entry.page];
  if (list) {
    const idx = list.findIndex((s) => s.id === entry.strokeId);
    if (idx !== -1) {
      const [removedStroke] = list.splice(idx, 1);
      redoStack.push({ kind: 'add', page: entry.page, stroke: removedStroke });
    }
    if (list.length === 0) delete strokesByPage[entry.page];
    renderPageInkLayer(entry.page);
    scheduleAutoSave();
    toast('Undo stroke', 600);
  }
}

function redoLastStroke() {
  const entry = redoStack.pop();
  if (!entry) return;
  if (entry.kind === 'snapshot') {
    const curSnap = cloneStrokesArray(strokesByPage[entry.page]);
    undoStack.push({ kind: 'snapshot', page: entry.page, prev: curSnap });
    if (!entry.prev || entry.prev.length === 0) delete strokesByPage[entry.page];
    else strokesByPage[entry.page] = entry.prev;
    renderPageInkLayer(entry.page);
    scheduleAutoSave();
    toast('Redo', 600);
    return;
  }
  if (entry.stroke) {
    if (!strokesByPage[entry.page]) strokesByPage[entry.page] = [];
    strokesByPage[entry.page].push(entry.stroke);
    undoStack.push({ kind: 'add', page: entry.page, strokeId: entry.stroke.id });
    renderPageInkLayer(entry.page);
    scheduleAutoSave();
    toast('Redo stroke', 600);
  }
}

function clearCurrentPageInk() {
  const pageNum = window.PDFViewerApplication?.pdfViewer?.currentPageNumber || 1;
  if (!strokesByPage[pageNum] || strokesByPage[pageNum].length === 0) {
    toast(`Page ${pageNum} has no notes`, 700);
    return;
  }
  undoStack.push({ kind: 'snapshot', page: pageNum, prev: cloneStrokesArray(strokesByPage[pageNum]) });
  if (undoStack.length > 100) undoStack.shift();
  delete strokesByPage[pageNum];
  renderPageInkLayer(pageNum);
  scheduleAutoSave();
  toast(`Cleared notes on page ${pageNum}`, 900);
}

/* ==========================================================================
   Vertical Toolbar-Anchored Pen Popover + Full Arrow-Key Menu Navigation
   Rows:
     0: Tools    [Pen] [Highlighter] [Eraser]
     1: Brushes  [Small] [Medium] [Large]      <-- initial focus on P/L/E!
     2: Colors A [Yellow] [Red] [Blue]
     3: Colors B [Green] [Amber] [Black/White]
     4: Actions  [Undo] [Clear] [Exit]
   ========================================================================== */
/** @type {Array<Array<HTMLElement>>} */
let menuGrid = [];

function updatePenPopoverUI() {
  const pop = document.getElementById('doqPenPopover');
  if (pop) {
    pop.querySelectorAll('[data-ink-tool]').forEach((b) => {
      b.classList.toggle('active', inkModeActive && b.dataset.inkTool === currentTool);
    });
    const selColor = activeColorId();
    const curBrushIdx = activeBrushIdxFor(currentTool);
    pop.querySelectorAll('[data-ink-color-id]').forEach((b) => {
      b.classList.toggle('active', b.dataset.inkColorId === selColor);
    });
    pop.querySelectorAll('[data-brush-idx]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.brushIdx) === curBrushIdx);
    });
    const statusEl = pop.querySelector('.doq-pen-status');
    if (statusEl) {
      if (!inkModeActive) {
        statusEl.textContent = 'P Pen · L Highlight · E Eraser';
      } else if (currentTool === 'eraser') {
        statusEl.textContent = 'Eraser · Space=Pan · H/S Exit';
      } else {
        const t = currentTool === 'pen' ? 'Pen' : 'Highlight';
        statusEl.textContent = `${t} · Shift=Line · Space=Pan`;
      }
    }
  }
  const btn = document.getElementById('doqPenButton');
  if (btn) {
    btn.classList.toggle('toggled', inkModeActive);
    btn.setAttribute('aria-pressed', String(inkModeActive));
    btn.setAttribute('aria-expanded', String(popoverOpen));
  }
  updateInkCursor();
}

let penHideTimer = null;

function focusActiveBrushButton() {
  const pop = document.getElementById('doqPenPopover');
  if (!pop) return;
  const curIdx = activeBrushIdxFor(currentTool);
  const activeBrush = pop.querySelector(`[data-brush-idx="${curIdx}"]`) || menuGrid[1]?.[1];
  if (activeBrush) {
    activeBrush.focus({ preventScroll: true });
  }
}

function setPenPopoverOpen(open, focusBrushes = false) {
  const pop = document.getElementById('doqPenPopover');
  if (!pop) return;
  if (penHideTimer) {
    clearTimeout(penHideTimer);
    penHideTimer = null;
  }
  popoverOpen = Boolean(open);
  pop.hidden = !popoverOpen;
  document.documentElement.setAttribute('data-doq-pen-popover-open', popoverOpen ? 'true' : 'false');
  if (!popoverOpen) popoverPinnedByKey = false;
  updatePenPopoverUI();
  if (popoverOpen && focusBrushes) {
    focusActiveBrushButton();
  }
}

function closePenPopoverAndFocusDoc() {
  setPenPopoverOpen(false, false);
  const vc = document.getElementById('viewerContainer');
  if (vc) {
    if (!vc.hasAttribute('tabindex')) vc.setAttribute('tabindex', '-1');
    vc.focus({ preventScroll: true });
  }
}

function enterInkMode(tool = 'pen', openPopover = false, showToastMsg = true) {
  inkModeActive = true;
  currentTool = tool;
  if (tool === 'pen' || tool === 'highlighter') {
    lastDrawTool = tool;
  }
  document.documentElement.setAttribute('data-doq-ink-active', 'true');
  document.documentElement.setAttribute('data-doq-ink-tool', currentTool);
  ensureWebSocket();
  if (openPopover) {
    popoverPinnedByKey = true;
    setPenPopoverOpen(true, true);
  } else {
    setPenPopoverOpen(false, false);
  }
  updatePenPopoverUI();
  if (showToastMsg) {
    const label = tool === 'pen'
      ? 'Pen (P)'
      : tool === 'highlighter'
        ? 'Highlighter (L)'
        : 'Eraser (E)';
    toast(label, 850);
  }
}

function exitInkMode() {
  if (!inkModeActive && !popoverOpen) return;
  inkModeActive = false;
  drawingState = null;
  releasePooledLiveCanvas();
  document.documentElement.setAttribute('data-doq-ink-active', 'false');
  document.documentElement.removeAttribute('data-doq-ink-tool');
  closePenPopoverAndFocusDoc();
  updatePenPopoverUI();
  applyPendingInkMessages();
}

function selectColorForCurrentTool(colorId) {
  if (currentTool === 'highlighter') {
    hlColorId = colorId;
  } else if (currentTool === 'eraser') {
    currentTool = lastDrawTool;
    if (currentTool === 'highlighter') hlColorId = colorId;
    else penColorId = colorId;
  } else {
    penColorId = colorId;
  }
  if (!inkModeActive) {
    enterInkMode(currentTool, true, false);
  } else {
    document.documentElement.setAttribute('data-doq-ink-tool', currentTool);
    updatePenPopoverUI();
  }
}

function selectBrushPreset(idx) {
  const clamped = Math.max(0, Math.min(BRUSH_PRESETS.length - 1, idx));
  const targetTool = (currentTool === 'highlighter' || currentTool === 'eraser') ? currentTool : 'pen';
  brushIdxByTool[targetTool] = clamped;
  saveBrushSizes();
  if (!inkModeActive) {
    enterInkMode(lastDrawTool, true, false);
  } else {
    updatePenPopoverUI();
  }
}

function applyFocusedMenuItem(el) {
  if (!el) return;
  if (el.dataset.inkTool) {
    currentTool = el.dataset.inkTool;
    if (currentTool === 'pen' || currentTool === 'highlighter') lastDrawTool = currentTool;
    inkModeActive = true;
    document.documentElement.setAttribute('data-doq-ink-active', 'true');
    document.documentElement.setAttribute('data-doq-ink-tool', currentTool);
    updatePenPopoverUI();
  } else if (el.dataset.brushIdx !== undefined) {
    selectBrushPreset(Number(el.dataset.brushIdx));
  } else if (el.dataset.inkColorId) {
    selectColorForCurrentTool(el.dataset.inkColorId);
  }
}

function handlePopoverKeyNav(e) {
  if (!popoverOpen) return;
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(e.code)) {
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();

  if (e.code === 'Escape') {
    closePenPopoverAndFocusDoc();
    return;
  }

  const active = document.activeElement;
  let r = -1;
  let c = -1;
  for (let i = 0; i < menuGrid.length; i++) {
    const idx = menuGrid[i].indexOf(active);
    if (idx !== -1) {
      r = i;
      c = idx;
      break;
    }
  }

  if (e.code === 'Enter') {
    if (r === menuGrid.length - 1 && active && typeof active.click === 'function') {
      active.click();
    } else {
      closePenPopoverAndFocusDoc();
    }
    return;
  }

  if (r === -1) {
    focusActiveBrushButton();
    return;
  }

  let nr = r;
  let nc = c;
  if (e.code === 'ArrowUp') {
    nr = (r - 1 + menuGrid.length) % menuGrid.length;
    nc = Math.min(c, menuGrid[nr].length - 1);
  } else if (e.code === 'ArrowDown') {
    nr = (r + 1) % menuGrid.length;
    nc = Math.min(c, menuGrid[nr].length - 1);
  } else if (e.code === 'ArrowLeft') {
    nc = (c - 1 + menuGrid[r].length) % menuGrid[r].length;
  } else if (e.code === 'ArrowRight') {
    nc = (c + 1) % menuGrid[r].length;
  }

  const target = menuGrid[nr]?.[nc];
  if (target) {
    target.focus({ preventScroll: true });
    if (nr < menuGrid.length - 1) applyFocusedMenuItem(target);
  }
}

function mountPenToolbarUI() {
  if (document.getElementById('doqPenContainer')) return;
  const toolbarRight = document.getElementById('toolbarViewerRight');
  if (!toolbarRight) return;

  const container = document.createElement('div');
  container.id = 'doqPenContainer';
  container.className = 'toolbarButtonWithContainer';

  const button = document.createElement('button');
  button.id = 'doqPenButton';
  button.type = 'button';
  button.title = 'Pen Tool (P) — Highlighter (L), Eraser (E)';
  button.setAttribute('aria-label', 'Pen Tool (P)');
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-pressed', 'false');
  button.appendChild(createSvgIcon([
    { tag: 'path', d: 'M14.8 2.8l2.4 2.4-9.8 9.8-3.9 1.1 1.1-3.9z' },
    { tag: 'line', x1: '12.4', y1: '5.2', x2: '14.8', y2: '7.6' },
    { tag: 'line', x1: '4.6', y1: '15.4', x2: '7.4', y2: '15.0' },
  ]));

  const popover = document.createElement('div');
  popover.id = 'doqPenPopover';
  popover.hidden = true;
  popover.tabIndex = -1;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'PDF Pen Menu');

  const mkBtn = (title, attrs, svgPaths, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'doq-ink-btn';
    b.title = title;
    b.setAttribute('aria-label', title);
    for (const [k, v] of Object.entries(attrs)) b.dataset[k] = v;
    if (svgPaths) b.appendChild(createSvgIcon(svgPaths));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  const mkLabel = (text) => {
    const d = document.createElement('div');
    d.className = 'doq-pen-section-label';
    d.textContent = text;
    return d;
  };

  // Row 0: Tools
  const rowTools = document.createElement('div');
  rowTools.className = 'doq-pen-row';

  const btnPen = mkBtn('Pen Tool (P)', { inkTool: 'pen' }, [
    { tag: 'path', d: 'M14.8 2.8l2.4 2.4-9.8 9.8-3.9 1.1 1.1-3.9z' },
    { tag: 'line', x1: '12.4', y1: '5.2', x2: '14.8', y2: '7.6' },
  ], () => enterInkMode('pen', true, false));

  const btnHl = mkBtn('Highlighter (L)', { inkTool: 'highlighter' }, [
    { tag: 'path', d: 'M12.5 2.5l4.2 4.2-6.2 6.2-4.2-4.2z' },
    { tag: 'path', d: 'M6.3 8.7L4 12.2l2.8 1.5 3.7-0.8' },
    { tag: 'rect', x: '2.5', y: '15.4', width: '15', height: '2.4', rx: '1', fill: 'currentColor', stroke: 'none' },
  ], () => enterInkMode('highlighter', true, false));

  const btnEraser = mkBtn('Eraser (E)', { inkTool: 'eraser' }, [
    { tag: 'path', d: 'M11.6 3.6l5 5-7.4 7.4H5.2l-2.3-2.3z' },
    { tag: 'line', x1: '7.8', y1: '7.4', x2: '12.8', y2: '12.4' },
    { tag: 'line', x1: '9.2', y1: '16', x2: '17.2', y2: '16' },
  ], () => enterInkMode('eraser', true, false));

  rowTools.appendChild(btnPen);
  rowTools.appendChild(btnHl);
  rowTools.appendChild(btnEraser);

  // Row 1: 3 Brush Width Presets
  const rowBrushes = document.createElement('div');
  rowBrushes.className = 'doq-pen-row';
  const brushBtns = [];
  BRUSH_PRESETS.forEach((w, idx) => {
    const wb = document.createElement('button');
    wb.type = 'button';
    wb.className = `doq-ink-wbtn doq-ink-w-${w.id}`;
    wb.dataset.brushIdx = String(idx);
    wb.title = `${w.label} Brush`;
    wb.setAttribute('aria-label', `${w.label} Brush`);
    const dot = document.createElement('span');
    dot.className = 'doq-ink-dot';
    wb.appendChild(dot);
    wb.addEventListener('click', (e) => {
      e.stopPropagation();
      selectBrushPreset(idx);
    });
    rowBrushes.appendChild(wb);
    brushBtns.push(wb);
  });

  // Rows 2 & 3: 2x3 Color Swatch Grid
  const rowColors1 = document.createElement('div');
  rowColors1.className = 'doq-pen-row doq-pen-colors';
  const rowColors2 = document.createElement('div');
  rowColors2.className = 'doq-pen-row doq-pen-colors';
  const colorBtns1 = [];
  const colorBtns2 = [];

  INK_COLORS.forEach((c, idx) => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = `doq-ink-swatch doq-ink-c-${c.id}`;
    sw.dataset.inkColorId = c.id;
    sw.title = c.label;
    sw.setAttribute('aria-label', c.label);
    sw.addEventListener('click', (e) => {
      e.stopPropagation();
      selectColorForCurrentTool(c.id);
    });
    if (idx < 3) {
      rowColors1.appendChild(sw);
      colorBtns1.push(sw);
    } else {
      rowColors2.appendChild(sw);
      colorBtns2.push(sw);
    }
  });

  // Row 4: Actions
  const rowActions = document.createElement('div');
  rowActions.className = 'doq-pen-row doq-pen-actions';

  const btnUndo = mkBtn('Undo (Ctrl+Z)', {}, [
    { tag: 'path', d: 'M5 8h7a4 4 0 1 1 0 8H9' },
    { tag: 'polyline', points: '8 5 5 8 8 11' },
  ], undoLastStroke);

  const btnClear = mkBtn('Clear Current Page Notes', {}, [
    { tag: 'polyline', points: '4 6 16 6' },
    { tag: 'path', d: 'M6 6v10a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6' },
    { tag: 'path', d: 'M8 6V4h4v2' },
  ], clearCurrentPageInk);

  const btnExit = mkBtn('Exit to Hand Tool (H)', {}, [
    { tag: 'line', x1: '5', y1: '5', x2: '15', y2: '15' },
    { tag: 'line', x1: '15', y1: '5', x2: '5', y2: '15' },
  ], () => {
    exitInkMode();
    try { window.PDFViewerApplication?.pdfCursorTools?.switchTool(1); } catch (_) { /* ignore */ }
    toast('Hand Tool (H)', 650);
  });

  rowActions.appendChild(btnUndo);
  rowActions.appendChild(btnClear);
  rowActions.appendChild(btnExit);

  menuGrid = [
    [btnPen, btnHl, btnEraser],
    brushBtns,
    colorBtns1,
    colorBtns2,
    [btnUndo, btnClear, btnExit],
  ];

  const statusLine = document.createElement('div');
  statusLine.className = 'doq-pen-status';

  popover.appendChild(mkLabel('Tool'));
  popover.appendChild(rowTools);
  popover.appendChild(mkLabel('Brush'));
  popover.appendChild(rowBrushes);
  popover.appendChild(mkLabel('Color'));
  popover.appendChild(rowColors1);
  popover.appendChild(rowColors2);
  popover.appendChild(rowActions);
  popover.appendChild(statusLine);

  container.appendChild(button);
  container.appendChild(popover);

  const secondaryToggle = document.getElementById('secondaryToolbarToggle');
  if (secondaryToggle && secondaryToggle.parentNode === toolbarRight) {
    toolbarRight.insertBefore(container, secondaryToggle);
  } else {
    toolbarRight.appendChild(container);
  }

  container.addEventListener('mouseenter', () => {
    setPenPopoverOpen(true, false);
  });
  container.addEventListener('mouseleave', () => {
    if (popoverPinnedByKey) return;
    if (penHideTimer) clearTimeout(penHideTimer);
    penHideTimer = setTimeout(() => setPenPopoverOpen(false, false), 180);
  });

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!inkModeActive) {
      enterInkMode('pen', true, true);
    } else if (popoverOpen) {
      closePenPopoverAndFocusDoc();
    } else {
      setPenPopoverOpen(true, true);
    }
  });

  popover.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('keydown', handlePopoverKeyNav, { capture: true });
  document.addEventListener('click', () => {
    if (popoverOpen) closePenPopoverAndFocusDoc();
  });

  updatePenPopoverUI();
}

function beginTempEraser(source) {
  if (tempEraserState && tempEraserState.active) {
    // Key repeats never get here, so a second key press means the release was missed:
    // keep the tool to go back to and time this press on its own.
    if (source === 'key' && tempEraserState.source === 'key') {
      tempEraserState.keyDownTs = performance.now();
      tempEraserState.didErase = false;
    }
    return;
  }
  tempEraserState = {
    active: true,
    source,
    prevInkActive: inkModeActive,
    prevTool: currentTool,
    keyDownTs: performance.now(),
    didErase: false,
  };
  document.documentElement.setAttribute('data-doq-ink-active', 'true');
  document.documentElement.setAttribute('data-doq-ink-tool', 'eraser');
  document.documentElement.setAttribute('data-doq-temp-eraser', 'true');
  updateInkCursor();
}

function endTempEraser(source, forceRestore = false) {
  if (!tempEraserState || !tempEraserState.active) return;
  if (!forceRestore && tempEraserState.source !== source) return;
  const st = tempEraserState;
  tempEraserState = null;
  document.documentElement.removeAttribute('data-doq-temp-eraser');

  const heldMs = performance.now() - st.keyDownTs;
  const wasTapKey = !forceRestore && source === 'key' && !st.didErase && heldMs < ERASER_TAP_MS;

  if (wasTapKey) {
    // Quick tap on 'E' / Stylus Button 1 -> Eraser <-> last drawing tool
    toggleEraserTool();
    return;
  }

  // Hold-to-erase (Stylus Button 1 / held 'E') -> snap right back to previous tool!
  if (st.prevInkActive) {
    inkModeActive = true;
    currentTool = st.prevTool;
    document.documentElement.setAttribute('data-doq-ink-active', 'true');
    document.documentElement.setAttribute('data-doq-ink-tool', currentTool);
  } else {
    inkModeActive = false;
    document.documentElement.setAttribute('data-doq-ink-active', 'false');
    document.documentElement.removeAttribute('data-doq-ink-tool');
  }
  updatePenPopoverUI();
}

function toggleEraserTool() {
  if (inkModeActive && currentTool === 'eraser') {
    enterInkMode(lastDrawTool, false, true);
    closePenPopoverAndFocusDoc();
  } else {
    enterInkMode('eraser', true, true);
  }
}

function handleToolHotkey(tool) {
  if (!inkModeActive) {
    enterInkMode(tool, true, true);
  } else if (popoverOpen && currentTool === tool) {
    closePenPopoverAndFocusDoc();
    const label = tool === 'pen' ? 'Pen' : tool === 'highlighter' ? 'Highlighter' : 'Eraser';
    toast(`${label} active (H/S to exit)`, 700);
  } else {
    enterInkMode(tool, true, currentTool !== tool);
  }
}

function initInkModule() {
  if (inkInitialized) return;
  inkInitialized = true;
  mountPenToolbarUI();
  attachDrawingListeners();

  document.addEventListener('doq:pen-hotkey', () => handleToolHotkey('pen'));
  document.addEventListener('doq:highlighter-hotkey', () => handleToolHotkey('highlighter'));
  document.addEventListener('doq:eraser-hotkey', () => toggleEraserTool());
  document.addEventListener('doq:eraser-key-down', () => beginTempEraser('key'));
  document.addEventListener('doq:eraser-key-up', () => endTempEraser('key'));
  document.addEventListener('doq:cursor-refresh', () => refreshReticleVisibilityNow());
  document.addEventListener('doq:exit-ink', () => {
    if (tempEraserState && tempEraserState.active) {
      tempEraserState = null;
      document.documentElement.removeAttribute('data-doq-temp-eraser');
    }
    exitInkMode();
  });
  document.addEventListener('doq:save-ink', () => saveInkToDisk(true));
  document.addEventListener('doq:reload-ink', () => {
    if (!PDF_URI) return;
    if (hasUnsavedChanges) saveInkToDisk(false);
    ensureWebSocket((sock) => {
      sock.send(JSON.stringify({ type: 'load_ink', pdfUri: PDF_URI, forceDisk: true }));
    });
    toast('Refreshed annotations (F5)', 900);
  });
  document.addEventListener('doq:open-in-zournal', (evt) => {
    if (!PDF_URI) return;
    const page = Number(evt?.detail?.page) || 1;
    ensureWebSocket((sock) => {
      if (hasUnsavedChanges) {
        if (draftSyncTimer) { clearTimeout(draftSyncTimer); draftSyncTimer = null; }
        if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
        sock.send(saveInkMessage(false));
      }
      sock.send(JSON.stringify({ type: 'open_in_zournal', pdfUri: PDF_URI, page }));
    });
  });
  document.addEventListener('doq:theme-changed', () => {
    updateInkCursor();
    redrawAllVisibleInkPages();
  });
  document.addEventListener('doq:scale-changed', () => {
    updateInkCursor();
    redrawAllVisibleInkPages();
  });

  // Watch for monitor/DPR resolution changes and keep ink backing buffers razor sharp
  const bindDprListener = () => {
    try {
      const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      const onChange = () => {
        redrawAllVisibleInkPages();
        bindDprListener();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
    } catch (_) { /* ignore */ }
  };
  bindDprListener();

  // Flush dirty strokes before webview unload/hide so rapid refreshes never lose strokes
  const flushDirtyNow = () => {
    if (!hasUnsavedChanges || !PDF_URI) return;
    saveInkToDisk(false);
  };
  window.addEventListener('beforeunload', flushDirtyNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushDirtyNow();
  });

  // Bridge API for doq-stylus.js deterministic state machine & live readout
  window.__doqInkApi = {
    getActiveState: () => ({ inkModeActive, currentTool, hasUnsavedChanges }),
    isDrawing: () => Boolean(drawingState),
    setTool: (tool, openPop = false) => {
      enterInkMode(tool, openPop, false);
      document.dispatchEvent(new CustomEvent('doq:tool-changed'));
    },
    exitInk: () => {
      exitInkMode();
      document.dispatchEvent(new CustomEvent('doq:tool-changed'));
    },
    undo: () => undoLastStroke(),
    redo: () => redoLastStroke(),
    beginTempEraser: () => beginTempEraser('stylus'),
    endTempEraser: () => endTempEraser('stylus'),
  };

  document.addEventListener('doq:open-dropped-pdf', (evt) => {
    const detail = evt?.detail || {};
    pendingDroppedFiles.clear();
    for (const f of (detail.files || [])) {
      if (f && f.name) pendingDroppedFiles.set(f.name, f);
    }
    ensureWebSocket((sock) => {
      sock.send(JSON.stringify({
        type: 'open_pdf',
        currentPdfUri: PDF_URI,
        targets: detail.targets || [],
        names: detail.names || [],
        fileMeta: detail.fileMeta || [],
      }));
    });
  });

  (async function hookPageRenders() {
    for (let i = 0; i < 80; i++) {
      if (window.PDFViewerApplication?.initializedPromise) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const app = window.PDFViewerApplication;
    if (!app?.initializedPromise) return;
    await app.initializedPromise;
    mountPenToolbarUI();
    setTimeout(() => ensureWebSocket(), 500);

    app.eventBus?.on('pagerendered', (evt) => {
      const pNum = evt?.pageNumber;
      if (pNum && strokesByPage[pNum]?.length) {
        renderPageInkLayer(pNum);
      }
    });
    app.eventBus?.on('pagesinit', () => {
      redrawAllVisibleInkPages();
    });
  })();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initInkModule, { once: true });
} else {
  initInkModule();
}
