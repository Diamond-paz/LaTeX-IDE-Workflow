import {
    STUDIO_THEMES,
    findThemeById,
    adaptInkColor,
    bakeThemeOnCanvas,
} from './themes.js';
import {
    MassSpringStabilizer,
    strokeHitTest,
    eraseStrokePartially,
    renderPageInk,
} from './inkEngine.js';

const vscode = acquireVsCodeApi();
const { pdfJsUri, pdfWorkerUri } = window.__STUDIO_CONFIG__;

const PEN_SIZES = { fine: 0.85, medium: 1.45, thick: 2.55 };
const HL_SIZES = { fine: 6.0, medium: 12.0, thick: 20.0 };
const ERASER_RADII = { fine: 6.0, medium: 14.0, thick: 26.0 };
const MAX_CACHED_PDF_PAGES = 64;
const MAX_CANVAS_PIXELS = 16000000;
const PDF_GRID_STEP_PT = 14.1732; // 5mm graph grid matching Zournal++

const state = {
    pdfDoc: null,
    totalPages: 0,
    currentPage: 1,
    zoom: 1.25,
    fitMode: 'width', // 'width' | 'page' | null
    pageDims: [],
    pagesAnnotations: {}, // { [pageNo]: { strokes: [], texts: [] } }
    undoStack: [],
    redoStack: [],
    isPdfBacked: false,
    hasModified: false,

    // Tool state (Default: Hand tool, default pen color: adaptive black #000000)
    tool: 'hand',
    prevToolBeforeZoom: 'hand',
    sizeKey: 'medium',
    colorIndex: 0,
    colorHex: '#000000',
    penLineStyle: 'plain',
    eraserMode: 'stroke',

    // Theme & Grid Overlay state (mirroring Zournal++ T1)
    activeThemeId: 'firefox-sepia',
    quickSlots: ['catppuccin-latte', 'firefox-sepia', 'dracula', 'catppuccin-mocha', 'bw-inverted'],
    gridEnabled: false,
    gridOpacity: 0.31,
    fullView: false,

    // Page shells & 64-page LRU rendered cache
    pageShells: new Map(),
    renderedOrder: [],
    renderTokens: new Map(),

    // Live drawing / laser / lasso / stylus state
    stabilizer: new MassSpringStabilizer(),
    activeStroke: null,
    activePageNo: null,
    activePointerId: null,
    shiftStartPt: null,
    laserTrails: new Map(),
    laserAnimId: 0,
    lassoPath: null, // [{x, y}] while drawing lasso
    selectedLasso: null, // { pageNo, strokeIds: Set<string>, bounds: {x,y,w,h}, dragging: bool, lastPt }

    // Temporary hold tools (Space -> Hand, Stylus Btn 1 / Huion 'E' hold/tap -> Eraser toggle)
    spaceHeld: false,
    spacePrevTool: 'hand',
    eKeyHeld: false,
    eKeyDownAt: 0,
    eKeyPrevTool: 'hand',
    eKeyWasAlreadyEraser: false,
    eKeyUsedErasing: false,
    lastNonEraserTool: 'pen',
    stylusEraserPrevTool: null,

    // Okular kinetic Hand drag + continuous GPU-transform drag/wheel zoom
    handDragging: false,
    handLastX: 0,
    handLastY: 0,
    panHistory: [],
    kineticVx: 0,
    kineticVy: 0,
    kineticRaf: 0,
    kineticLastTs: 0,

    dragZoomActive: false,
    dragZoomPointerId: null,
    dragZoomStartScale: 1.25,
    dragZoomLiveFactor: 1.0,
    dragZoomLastY: 0,
    dragZoomAnchorClientX: 0,
    dragZoomAnchorClientY: 0,
    dragZoomStartScrollLeft: 0,
    dragZoomStartScrollTop: 0,

    wheelZoomActive: false,
    wheelZoomStartScale: 1.25,
    wheelZoomLiveFactor: 1.0,
    wheelZoomAnchorClientX: 0,
    wheelZoomAnchorClientY: 0,
    wheelZoomStartScrollLeft: 0,
    wheelZoomStartScrollTop: 0,
    wheelZoomCommitTimer: 0,
};

// DOM references
const rootEl = document.getElementById('studioRoot');
const viewportEl = document.getElementById('viewport');
const pagesLayerEl = document.getElementById('pagesLayer');
const leftToolbarEl = document.getElementById('leftToolbar');
const colorPaletteGroupEl = document.getElementById('colorPaletteGroup');
const customColorInputEl = document.getElementById('customColorInput');
const themeSwatchesEl = document.getElementById('themeSwatches');
const themesPopoverEl = document.getElementById('themesPopover');
const btnMoreThemes = document.getElementById('btnMoreThemes');
const btnGridToggle = document.getElementById('btnGridToggle');
const btnGridPopover = document.getElementById('btnGridPopover');
const gridPopoverEl = document.getElementById('gridPopover');
const gridOpacitySliderEl = document.getElementById('gridOpacitySlider');
const gridOpacityLabelEl = document.getElementById('gridOpacityLabel');
const pageIndicatorEl = document.getElementById('pageIndicator');
const syncBadgeEl = document.getElementById('syncBadge');
const floatingToolboxEl = document.getElementById('floatingToolbox');
const reticleEl = document.getElementById('studioCursorReticle');
const btnUndo = document.getElementById('btnUndo');
const btnRedo = document.getElementById('btnRedo');

let pdfjsLib = null;
let observer = null;

function getActiveTheme() {
    return findThemeById(state.activeThemeId);
}

function getSafeDprForPage(cssW, cssH) {
    const baseDpr = Math.min(2.5, Math.max(1.75, window.devicePixelRatio || 1));
    const pixels = cssW * cssH * baseDpr * baseDpr;
    if (pixels > MAX_CANVAS_PIXELS) {
        return Math.max(0.75, baseDpr * Math.sqrt(MAX_CANVAS_PIXELS / pixels));
    }
    return baseDpr;
}

function getEffectiveBrushWidth() {
    if (state.tool === 'highlighter') return HL_SIZES[state.sizeKey] || 12.0;
    if (state.tool === 'eraser') return ERASER_RADII[state.sizeKey] || 14.0;
    return PEN_SIZES[state.sizeKey] || 1.45;
}

function ensurePageData(pageNo) {
    if (!state.pagesAnnotations[pageNo]) {
        state.pagesAnnotations[pageNo] = { strokes: [], texts: [] };
    }
    return state.pagesAnnotations[pageNo];
}

function pageHasAnnotations(pageNo) {
    const d = state.pagesAnnotations[pageNo];
    return Boolean(d && ((d.strokes && d.strokes.length) || (d.texts && d.texts.length)));
}

function snapshotAnnotations() {
    return JSON.parse(JSON.stringify(state.pagesAnnotations));
}

function pushUndoSnapshot() {
    state.undoStack.push(snapshotAnnotations());
    if (state.undoStack.length > 100) state.undoStack.shift();
    state.redoStack.length = 0;
    updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
    btnUndo.disabled = state.undoStack.length === 0;
    btnRedo.disabled = state.redoStack.length === 0;
}

function triggerAutoSync() {
    if (!state.isPdfBacked) return;
    state.hasModified = true;
    syncBadgeEl.textContent = 'Syncing...';
    syncBadgeEl.className = 'sync-badge';
    vscode.postMessage({
        type: 'syncAnnotations',
        pageDimensions: state.pageDims,
        pagesAnnotations: state.pagesAnnotations,
    });
}

function ensureInkCanvasSized(pageNo, shell) {
    const dim = state.pageDims[pageNo - 1];
    if (!dim) return null;
    const cssW = Math.max(1, Math.round(dim.width * state.zoom));
    const cssH = Math.max(1, Math.round(dim.height * state.zoom));
    const dpr = getSafeDprForPage(cssW, cssH);
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (shell.inkCanvas.width !== targetW || shell.inkCanvas.height !== targetH) {
        shell.inkCanvas.width = targetW;
        shell.inkCanvas.height = targetH;
    }
    return dpr;
}

function drawGridOverlay(ctx, pageW, pageH, scale) {
    if (!state.isPdfBacked || !state.gridEnabled) return;
    const theme = getActiveTheme();
    const alpha = Math.max(0.05, Math.min(1.0, state.gridOpacity));

    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = theme.isDark
        ? `rgba(191, 209, 240, ${alpha.toFixed(3)})`
        : `rgba(71, 97, 138, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(0.35, 0.6 / Math.max(0.5, state.zoom));
    ctx.beginPath();
    for (let x = PDF_GRID_STEP_PT; x < pageW; x += PDF_GRID_STEP_PT) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, pageH);
    }
    for (let y = PDF_GRID_STEP_PT; y < pageH; y += PDF_GRID_STEP_PT) {
        ctx.moveTo(0, y);
        ctx.lineTo(pageW, y);
    }
    ctx.stroke();
    ctx.restore();
}

function drawLassoOverlay(ctx, pageNo, scale) {
    const pathPts = state.activePageNo === pageNo ? state.lassoPath : null;
    if (pathPts && pathPts.length > 1) {
        ctx.save();
        ctx.scale(scale, scale);
        ctx.strokeStyle = '#58a6ff';
        ctx.fillStyle = 'rgba(88, 166, 255, 0.12)';
        ctx.lineWidth = Math.max(1.0, 1.5 / Math.max(0.5, state.zoom));
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pathPts[0].x, pathPts[0].y);
        for (let i = 1; i < pathPts.length; i++) ctx.lineTo(pathPts[i].x, pathPts[i].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    if (state.selectedLasso && state.selectedLasso.pageNo === pageNo && state.selectedLasso.bounds) {
        const b = state.selectedLasso.bounds;
        ctx.save();
        ctx.scale(scale, scale);
        ctx.strokeStyle = '#58a6ff';
        ctx.fillStyle = 'rgba(88, 166, 255, 0.08)';
        ctx.lineWidth = Math.max(1.0, 1.5 / Math.max(0.5, state.zoom));
        ctx.setLineDash([5, 3]);
        ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
        ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
        ctx.restore();
    }
}

function redrawPageInk(pageNo) {
    const shell = state.pageShells.get(pageNo);
    if (!shell) return;
    const hasContent =
        pageHasAnnotations(pageNo) ||
        (state.activePageNo === pageNo && (state.activeStroke || state.lassoPath)) ||
        (state.selectedLasso && state.selectedLasso.pageNo === pageNo) ||
        ((state.laserTrails.get(pageNo) || []).length > 0) ||
        (state.isPdfBacked && state.gridEnabled);

    if (!shell.isVisible && !hasContent) {
        if (shell.inkCanvas.width > 1 || shell.inkCanvas.height > 1) {
            shell.inkCanvas.width = 1;
            shell.inkCanvas.height = 1;
        }
        return;
    }

    const dpr = ensureInkCanvasSized(pageNo, shell);
    if (!dpr) return;

    const ctx = shell.inkCanvas.getContext('2d');
    const active = state.activePageNo === pageNo ? state.activeStroke : null;
    const trails = state.laserTrails.get(pageNo) || [];
    const scale = state.zoom * dpr;

    renderPageInk(ctx, scale, state.pagesAnnotations[pageNo], getActiveTheme(), active, trails);

    const dim = state.pageDims[pageNo - 1];
    if (dim) {
        drawGridOverlay(ctx, dim.width, dim.height, scale);
    }
    drawLassoOverlay(ctx, pageNo, scale);
}

function redrawAllInk() {
    for (const pageNo of state.pageShells.keys()) {
        redrawPageInk(pageNo);
    }
}

// ============================================================================
// Enlarged Circular Characteristic-Color Theme Icons & Drag-and-Drop Menu
// ============================================================================
function createSwatchElement(theme, { small = false, slotIndex = -1, showActive = true } = {}) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'theme-swatch-btn' + (small ? ' swatch-sm' : '') +
        (showActive && theme.id === state.activeThemeId ? ' active' : '');
    el.style.setProperty('--sw-bg', theme.bg);
    el.style.setProperty('--sw-accent', theme.border);
    el.style.setProperty('--sw-fg', theme.fg);
    el.title = slotIndex >= 0
        ? `Slot ${slotIndex + 1}: ${theme.name} (Drag to reorder • T to cycle)`
        : `Theme: ${theme.name} (T to cycle)`;

    const dot = document.createElement('span');
    dot.className = 'theme-swatch-dot';
    el.appendChild(dot);

    if (slotIndex >= 0) {
        attachSlotDragAndDrop(el, slotIndex, theme.id);
    }
    return el;
}

function handleSlotDrop(targetSlotIdx, payload) {
    if (!payload) return;
    if (payload.startsWith('SLOT:')) {
        const parts = payload.split(':');
        const srcIdx = Number(parts[1]);
        if (Number.isInteger(srcIdx) && srcIdx >= 0 && srcIdx < 5 && srcIdx !== targetSlotIdx) {
            const tmp = state.quickSlots[srcIdx];
            state.quickSlots[srcIdx] = state.quickSlots[targetSlotIdx];
            state.quickSlots[targetSlotIdx] = tmp;
        }
    } else {
        const found = findThemeById(payload);
        if (found.id !== 'original-white') {
            state.quickSlots[targetSlotIdx] = found.id;
        }
    }
    vscode.postMessage({
        type: 'saveThemeState',
        activeThemeId: state.activeThemeId,
        quickSlots: state.quickSlots,
    });
    rebuildThemeSwatches();
    if (!themesPopoverEl.classList.contains('hidden')) {
        rebuildThemesPopover();
    }
}

function attachSlotDragAndDrop(el, slotIdx, themeId) {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', `SLOT:${slotIdx}:${themeId}`);
        e.dataTransfer.effectAllowed = 'copyMove';
    });
    el.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', () => {
        el.classList.remove('drag-over');
    });
    el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('drag-over');
        handleSlotDrop(slotIdx, e.dataTransfer.getData('text/plain'));
    });
}

function rebuildThemeSwatches() {
    themeSwatchesEl.innerHTML = '';

    // Fixed Slot 0: Original White
    const whiteTheme = findThemeById('original-white');
    const whiteBtn = createSwatchElement(whiteTheme, { slotIndex: -1, showActive: true });
    whiteBtn.title = 'Slot 0 (Fixed): Original White (T to cycle)';
    whiteBtn.addEventListener('click', () => applyTheme('original-white', true));
    themeSwatchesEl.appendChild(whiteBtn);

    // Customizable Slots 1..5
    state.quickSlots.forEach((id, sIdx) => {
        const t = findThemeById(id);
        const btn = createSwatchElement(t, { slotIndex: sIdx, showActive: true });
        btn.addEventListener('click', () => applyTheme(t.id, true));
        themeSwatchesEl.appendChild(btn);
    });
}

function rebuildThemesPopover() {
    themesPopoverEl.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'pop-header';
    header.innerHTML = '<strong>Quick Slots</strong> <small>(Drag themes onto slots 1–5, or reorder)</small>';
    themesPopoverEl.appendChild(header);

    const slotsRow = document.createElement('div');
    slotsRow.className = 'pop-slots-row';

    const whiteTheme = findThemeById('original-white');
    const whiteBtn = createSwatchElement(whiteTheme, { slotIndex: -1, showActive: true });
    whiteBtn.title = 'Slot 0 (Fixed): Original White';
    whiteBtn.addEventListener('click', () => {
        themesPopoverEl.classList.add('hidden');
        applyTheme('original-white', true);
    });
    slotsRow.appendChild(whiteBtn);

    state.quickSlots.forEach((id, sIdx) => {
        const t = findThemeById(id);
        const btn = createSwatchElement(t, { slotIndex: sIdx, showActive: true });
        btn.addEventListener('click', () => {
            themesPopoverEl.classList.add('hidden');
            applyTheme(t.id, true);
        });
        slotsRow.appendChild(btn);
    });
    themesPopoverEl.appendChild(slotsRow);

    let lastCat = '';
    for (const t of STUDIO_THEMES) {
        if (t.category !== lastCat) {
            lastCat = t.category;
            const catEl = document.createElement('div');
            catEl.className = 'pop-cat';
            catEl.textContent = lastCat;
            themesPopoverEl.appendChild(catEl);
        }

        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'pop-theme-row';
        if (t.id !== 'original-white') {
            row.draggable = true;
            row.title = 'Click to apply • Drag onto quick slots 1–5';
            row.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', t.id);
                e.dataTransfer.effectAllowed = 'copy';
            });
        } else {
            row.title = 'Click to apply (Fixed in Slot 0)';
        }

        const sw = createSwatchElement(t, { small: true, slotIndex: -1, showActive: false });
        sw.tabIndex = -1;
        sw.style.pointerEvents = 'none';

        const lbl = document.createElement('span');
        lbl.className = 'pop-theme-name';
        lbl.textContent = t.name + (t.id === state.activeThemeId ? ' ✓' : '');

        row.appendChild(sw);
        row.appendChild(lbl);

        if (t.id !== 'original-white') {
            const handle = document.createElement('span');
            handle.className = 'pop-drag-handle';
            handle.textContent = '⠿';
            row.appendChild(handle);
        }

        row.addEventListener('click', () => {
            themesPopoverEl.classList.add('hidden');
            applyTheme(t.id, true);
        });
        themesPopoverEl.appendChild(row);
    }
}

function rebuildDynamicPalette() {
    const theme = getActiveTheme();
    colorPaletteGroupEl.innerHTML = '';

    if (state.colorIndex >= 0 && state.colorIndex < theme.palette.length) {
        state.colorHex = theme.palette[state.colorIndex].hex;
    }

    theme.palette.forEach((entry, idx) => {
        const btn = document.createElement('button');
        btn.className = 'color-btn' + (state.colorIndex === idx ? ' active' : '');
        btn.tabIndex = 0;
        const shortcutKey = idx < 9 ? String(idx + 1) : idx === 9 ? '0' : '';
        btn.title = shortcutKey ? `${entry.name} (${shortcutKey})` : entry.name;

        if (idx === 0 && theme.enabled && theme.isDark) {
            btn.style.background = `linear-gradient(135deg, #000000 50%, ${theme.fg} 50%)`;
        } else {
            btn.style.background = entry.hex;
        }

        btn.addEventListener('click', () => {
            state.colorIndex = idx;
            state.colorHex = entry.hex;
            customColorInputEl.value = entry.hex;
            rebuildDynamicPalette();
            updateReticleStyle();
        });
        colorPaletteGroupEl.appendChild(btn);
    });
}

function applyTheme(themeId, persist = true) {
    const theme = findThemeById(themeId);
    state.activeThemeId = theme.id;

    document.documentElement.style.setProperty('--studio-surround', theme.surround);
    document.documentElement.style.setProperty('--studio-border', theme.border);

    rebuildThemeSwatches();
    rebuildDynamicPalette();
    updateReticleStyle();

    if (persist) {
        vscode.postMessage({
            type: 'saveThemeState',
            activeThemeId: theme.id,
            quickSlots: state.quickSlots,
        });
    }

    for (const [pageNo, shell] of state.pageShells.entries()) {
        shell.renderedThemeId = null;
        if (shell.isVisible) {
            renderPdfPage(pageNo);
        }
        redrawPageInk(pageNo);
    }
}

function cycleQuickTheme() {
    const order = ['original-white', ...state.quickSlots];
    const idx = order.indexOf(state.activeThemeId);
    const next = order[(idx + 1) % order.length];
    applyTheme(next, true);
}

// ============================================================================
// PDF Grid Overlay (G hotkey + opacity slider, default 31%)
// ============================================================================
function syncGridUI() {
    btnGridToggle.classList.toggle('active', state.gridEnabled);
    const pct = Math.round(state.gridOpacity * 100);
    gridOpacitySliderEl.value = String(pct);
    gridOpacityLabelEl.textContent = `${pct}%`;
}

function setGridEnabled(enabled, persist = true) {
    state.gridEnabled = Boolean(enabled);
    syncGridUI();
    redrawAllInk();
    if (persist) {
        vscode.postMessage({ type: 'saveGridState', enabled: state.gridEnabled, opacity: state.gridOpacity });
    }
}

function setGridOpacity(opacity, persist = true) {
    state.gridOpacity = Math.max(0.05, Math.min(1.0, opacity));
    if (!state.gridEnabled) state.gridEnabled = true;
    syncGridUI();
    redrawAllInk();
    if (persist) {
        vscode.postMessage({ type: 'saveGridState', enabled: state.gridEnabled, opacity: state.gridOpacity });
    }
}

// ============================================================================
// Tool Selection, Left-Sidebar Keyboard Focus & RAF-Coalesced GPU Reticle
// ============================================================================
function selectTool(toolName, { focusSidebar = false } = {}) {
    if (toolName === 'zoom' && state.tool !== 'zoom') {
        state.prevToolBeforeZoom = state.tool;
    }
    if (toolName !== 'eraser' && toolName !== 'zoom' && !state.spaceHeld) {
        state.lastNonEraserTool = toolName;
    }
    if (toolName !== 'lasso' && state.selectedLasso) {
        const p = state.selectedLasso.pageNo;
        state.selectedLasso = null;
        redrawPageInk(p);
    }
    state.tool = toolName;
    document.querySelectorAll('.tool-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tool === toolName);
    });
    viewportEl.className = `tool-${toolName}`;
    updateReticleStyle();

    if (focusSidebar && (toolName === 'pen' || toolName === 'eraser' || toolName === 'highlighter')) {
        const activeSize = leftToolbarEl.querySelector('.size-btn.active') || leftToolbarEl.querySelector('button');
        if (activeSize) activeSize.focus();
    } else if (toolName === 'hand' || toolName === 'zoom' || toolName === 'lasso') {
        viewportEl.focus();
    }
}

function selectSize(sizeKey) {
    state.sizeKey = sizeKey;
    document.querySelectorAll('.size-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.size === sizeKey);
    });
    updateReticleStyle();
}

function updateReticleStyle() {
    const theme = getActiveTheme();
    if (state.tool === 'eraser') {
        const d = Math.max(10, Math.round(ERASER_RADII[state.sizeKey] * 2 * state.zoom));
        reticleEl.style.width = `${d}px`;
        reticleEl.style.height = `${d}px`;
        reticleEl.style.borderRadius = '50%';
        reticleEl.style.border = '1.8px dashed #f85149';
        reticleEl.style.background = 'rgba(248, 81, 73, 0.14)';
        reticleEl.style.marginLeft = `${-d / 2}px`;
        reticleEl.style.marginTop = `${-d / 2}px`;
    } else if (state.tool === 'highlighter') {
        const h = Math.max(10, Math.round(HL_SIZES[state.sizeKey] * state.zoom));
        const w = Math.max(5, Math.round(h * 0.42));
        const col = adaptInkColor(state.colorHex, theme);
        reticleEl.style.width = `${w}px`;
        reticleEl.style.height = `${h}px`;
        reticleEl.style.borderRadius = '2px';
        reticleEl.style.border = `1.5px solid ${col}`;
        reticleEl.style.background = `${col}44`;
        reticleEl.style.marginLeft = `${-w / 2}px`;
        reticleEl.style.marginTop = `${-h / 2}px`;
    } else if (state.tool === 'pen' || state.tool === 'laser') {
        const d = Math.max(5, Math.round(PEN_SIZES[state.sizeKey] * state.zoom + 3));
        const col = state.tool === 'laser' ? '#ff3030' : adaptInkColor(state.colorHex, theme);
        reticleEl.style.width = `${d}px`;
        reticleEl.style.height = `${d}px`;
        reticleEl.style.borderRadius = '50%';
        reticleEl.style.border = `1.5px solid ${col}`;
        reticleEl.style.background = `${col}88`;
        reticleEl.style.marginLeft = `${-d / 2}px`;
        reticleEl.style.marginTop = `${-d / 2}px`;
    } else {
        reticleEl.classList.add('hidden');
    }
}

let reticleRaf = 0;
let reticleX = 0;
let reticleY = 0;
let reticleTarget = null;

function flushReticleFrame() {
    reticleRaf = 0;
    const toolShow = state.tool === 'eraser' || state.tool === 'highlighter' || state.tool === 'pen' || state.tool === 'laser';
    const show = toolShow && !state.dragZoomActive && !state.handDragging &&
        (state.activeStroke || (reticleTarget && viewportEl.contains(reticleTarget)));
    if (show) {
        reticleEl.classList.remove('hidden');
        reticleEl.style.transform = `translate3d(${reticleX}px, ${reticleY}px, 0)`;
    } else {
        reticleEl.classList.add('hidden');
    }
}

window.addEventListener('pointermove', (ev) => {
    reticleX = ev.clientX;
    reticleY = ev.clientY;
    reticleTarget = ev.target;
    if (!reticleRaf) {
        reticleRaf = requestAnimationFrame(flushReticleFrame);
    }
}, { capture: true, passive: true });

// ============================================================================
// High-Resource Cancelable Double-Buffered PDF.js Renderer (Instant Page-1 Boot)
// ============================================================================
function markCacheUse(pageNo) {
    const idx = state.renderedOrder.indexOf(pageNo);
    if (idx !== -1) state.renderedOrder.splice(idx, 1);
    state.renderedOrder.push(pageNo);

    while (state.renderedOrder.length > MAX_CACHED_PDF_PAGES) {
        const evictNo = state.renderedOrder.shift();
        const shell = state.pageShells.get(evictNo);
        if (shell && !shell.isVisible) {
            if (shell.activeRenderTask) {
                try { shell.activeRenderTask.cancel(); } catch {}
                shell.activeRenderTask = null;
            }
            shell.pdfCanvas.width = 1;
            shell.pdfCanvas.height = 1;
            shell.renderedZoom = 0;
            shell.renderedThemeId = null;
            if (!pageHasAnnotations(evictNo) && !(state.isPdfBacked && state.gridEnabled)) {
                shell.inkCanvas.width = 1;
                shell.inkCanvas.height = 1;
            }
        }
    }
}

async function renderPdfPage(pageNo) {
    if (!state.pdfDoc) return;
    const shell = state.pageShells.get(pageNo);
    if (!shell) return;
    const theme = getActiveTheme();

    if (shell.renderedZoom === state.zoom && shell.renderedThemeId === theme.id) {
        return;
    }

    if (shell.activeRenderTask) {
        try { shell.activeRenderTask.cancel(); } catch {}
        shell.activeRenderTask = null;
    }

    const token = (state.renderTokens.get(pageNo) || 0) + 1;
    state.renderTokens.set(pageNo, token);
    const targetZoom = state.zoom;

    let page;
    try {
        page = await state.pdfDoc.getPage(pageNo);
    } catch {
        return;
    }
    if (state.renderTokens.get(pageNo) !== token) return;

    // Refine page dimensions lazily if this page differs from Page 1
    const vp1 = page.getViewport({ scale: 1.0 });
    const existingDim = state.pageDims[pageNo - 1];
    if (!existingDim || Math.abs(existingDim.width - vp1.width) > 0.5 || Math.abs(existingDim.height - vp1.height) > 0.5) {
        state.pageDims[pageNo - 1] = { width: vp1.width, height: vp1.height };
        shell.root.style.width = `${Math.round(vp1.width * targetZoom)}px`;
        shell.root.style.height = `${Math.round(vp1.height * targetZoom)}px`;
    }

    const cssW = Math.max(1, vp1.width * targetZoom);
    const cssH = Math.max(1, vp1.height * targetZoom);
    const dpr = getSafeDprForPage(cssW, cssH);
    const viewport = page.getViewport({ scale: targetZoom * dpr });

    // Double-buffer onto an offscreen canvas so pages NEVER flash white or throw concurrent render errors
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.floor(viewport.width));
    offscreen.height = Math.max(1, Math.floor(viewport.height));
    const offCtx = offscreen.getContext('2d');
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

    const renderTask = page.render({ canvasContext: offCtx, viewport });
    shell.activeRenderTask = renderTask;

    try {
        await renderTask.promise;
    } catch (err) {
        if (err && err.name === 'RenderingCancelledException') return;
        return;
    } finally {
        if (shell.activeRenderTask === renderTask) {
            shell.activeRenderTask = null;
        }
    }
    if (state.renderTokens.get(pageNo) !== token) return;

    if (theme.enabled) {
        bakeThemeOnCanvas(offCtx, offscreen.width, offscreen.height, theme);
    }

    // Atomic blit onto live page canvas
    shell.pdfCanvas.width = offscreen.width;
    shell.pdfCanvas.height = offscreen.height;
    const dstCtx = shell.pdfCanvas.getContext('2d');
    dstCtx.drawImage(offscreen, 0, 0);

    shell.renderedZoom = targetZoom;
    shell.renderedThemeId = theme.id;
    markCacheUse(pageNo);
}

function rerenderVisiblePagesNow() {
    const vRect = viewportEl.getBoundingClientRect();
    let firstVis = Infinity;
    let lastVis = -1;

    for (let p = 1; p <= state.totalPages; p++) {
        const shell = state.pageShells.get(p);
        if (!shell) continue;
        const r = shell.root.getBoundingClientRect();
        const intersects = r.bottom >= vRect.top - 512 && r.top <= vRect.bottom + 512;
        shell.isVisible = intersects;
        if (intersects) {
            if (p < firstVis) firstVis = p;
            if (p > lastVis) lastVis = p;
        }
    }
    if (lastVis >= firstVis) {
        const lo = Math.max(1, firstVis - 1);
        const hi = Math.min(state.totalPages, lastVis + 1);
        for (let p = lo; p <= hi; p++) {
            const shell = state.pageShells.get(p);
            if (!shell) continue;
            shell.isVisible = true;
            if (shell.renderedZoom !== state.zoom || shell.renderedThemeId !== state.activeThemeId) {
                renderPdfPage(p);
            }
            redrawPageInk(p);
        }
    }
}

function resizeAllPageShells() {
    for (let p = 1; p <= state.totalPages; p++) {
        const shell = state.pageShells.get(p);
        const dim = state.pageDims[p - 1];
        if (!shell || !dim) continue;

        shell.root.style.width = `${Math.round(dim.width * state.zoom)}px`;
        shell.root.style.height = `${Math.round(dim.height * state.zoom)}px`;
    }
    updateReticleStyle();
}

async function decodeBase64ToUint8Array(base64) {
    try {
        const resp = await fetch(`data:application/pdf;base64,${base64}`);
        const buf = await resp.arrayBuffer();
        return new Uint8Array(buf);
    } catch {
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }
}

async function loadPdfFromBase64(pdfBase64) {
    if (!pdfjsLib) {
        pdfjsLib = await import(pdfJsUri);
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUri;
    }

    const bytes = await decodeBase64ToUint8Array(pdfBase64);
    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    state.pdfDoc = await loadingTask.promise;
    state.totalPages = state.pdfDoc.numPages;

    // Fetch ONLY Page 1 upfront for instant boot!
    const pg1 = await state.pdfDoc.getPage(1);
    const vp1 = pg1.getViewport({ scale: 1.0 });
    state.pageDims = Array.from({ length: state.totalPages }, () => ({ width: vp1.width, height: vp1.height }));

    const availW = Math.max(300, viewportEl.clientWidth - 64);
    state.zoom = Math.max(0.5, Math.min(2.5, availW / vp1.width));
    state.fitMode = 'width';

    pagesLayerEl.innerHTML = '';
    state.pageShells.clear();
    state.renderedOrder = [];

    if (observer) observer.disconnect();
    observer = new IntersectionObserver(
        (entries) => {
            let bestPage = state.currentPage;
            let bestRatio = 0;
            for (const entry of entries) {
                const pNo = Number(entry.target.dataset.pageNo);
                const shell = state.pageShells.get(pNo);
                if (!shell) continue;
                shell.isVisible = entry.isIntersecting;
                if (entry.isIntersecting) {
                    renderPdfPage(pNo);
                    redrawPageInk(pNo);
                    if (entry.intersectionRatio > bestRatio) {
                        bestRatio = entry.intersectionRatio;
                        bestPage = pNo;
                    }
                }
            }
            if (bestRatio > 0) {
                setCurrentPage(bestPage);
            }
        },
        { root: viewportEl, rootMargin: '512px 0px 512px 0px', threshold: [0, 0.25, 0.6] }
    );

    const frag = document.createDocumentFragment();
    for (let p = 1; p <= state.totalPages; p++) {
        const shellEl = document.createElement('div');
        shellEl.className = 'pdf-page-shell' + (p === 1 ? ' selected' : '');
        shellEl.dataset.pageNo = String(p);
        shellEl.style.width = `${Math.round(vp1.width * state.zoom)}px`;
        shellEl.style.height = `${Math.round(vp1.height * state.zoom)}px`;

        const pdfCanvas = document.createElement('canvas');
        pdfCanvas.className = 'pdf-canvas';
        pdfCanvas.width = 1;
        pdfCanvas.height = 1;

        // Lazy inkCanvas allocation (1x1 until page becomes visible or has annotations)
        const inkCanvas = document.createElement('canvas');
        inkCanvas.className = 'ink-canvas';
        inkCanvas.width = 1;
        inkCanvas.height = 1;

        shellEl.appendChild(pdfCanvas);
        shellEl.appendChild(inkCanvas);
        frag.appendChild(shellEl);

        const shell = {
            root: shellEl,
            pdfCanvas,
            inkCanvas,
            isVisible: p <= 3,
            renderedZoom: 0,
            renderedThemeId: null,
            activeRenderTask: null,
        };
        state.pageShells.set(p, shell);
        attachPageInkEvents(p, inkCanvas);
        observer.observe(shellEl);
    }
    pagesLayerEl.appendChild(frag);

    setCurrentPage(1);
    rerenderVisiblePagesNow();
}

function setCurrentPage(pageNo) {
    state.currentPage = Math.max(1, Math.min(state.totalPages || 1, pageNo));
    pageIndicatorEl.textContent = `${state.currentPage} / ${state.totalPages || 1}`;
    for (const [p, shell] of state.pageShells.entries()) {
        shell.root.classList.toggle('selected', p === state.currentPage);
    }
}

function scrollToPage(pageNo) {
    const clamped = Math.max(1, Math.min(state.totalPages || 1, pageNo));
    const shell = state.pageShells.get(clamped);
    if (shell) {
        shell.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentPage(clamped);
    }
}

function setZoomAnchored(newZoom, anchorClientX, anchorClientY) {
    const clamped = Math.max(0.35, Math.min(5.0, newZoom));
    if (Math.abs(clamped - state.zoom) < 1e-4) return;
    const rect = viewportEl.getBoundingClientRect();
    const vx = (anchorClientX ?? (rect.left + rect.width / 2)) - rect.left;
    const vy = (anchorClientY ?? (rect.top + rect.height / 2)) - rect.top;

    const docX = (viewportEl.scrollLeft + vx) / state.zoom;
    const docY = (viewportEl.scrollTop + vy) / state.zoom;

    state.zoom = clamped;
    resizeAllPageShells();

    viewportEl.scrollLeft = docX * state.zoom - vx;
    viewportEl.scrollTop = docY * state.zoom - vy;

    // Immediately force crisp HiDPI re-rasterization for all visible pages (fixes blurry zoom!)
    requestAnimationFrame(rerenderVisiblePagesNow);
}

function toggleFitWidthOrPage() {
    if (!state.pageDims.length) return;
    const dim = state.pageDims[Math.max(0, state.currentPage - 1)] || state.pageDims[0];
    const availW = Math.max(300, viewportEl.clientWidth - 64);
    const availH = Math.max(240, viewportEl.clientHeight - 40);
    const fitWidth = Math.max(0.5, Math.min(3.0, availW / dim.width));
    const fitPage = Math.max(0.35, Math.min(3.0, Math.min(availW / dim.width, availH / dim.height)));

    if (state.fitMode === 'width' || Math.abs(state.zoom - fitWidth) < 0.02) {
        state.fitMode = 'page';
        setZoomAnchored(fitPage);
    } else {
        state.fitMode = 'width';
        setZoomAnchored(fitWidth);
    }
}

// ============================================================================
// Okular Smooth Kinetic Hand Panning + GPU-Transform Drag/Wheel Zoom
// ============================================================================
function stopKineticPan() {
    if (state.kineticRaf) {
        cancelAnimationFrame(state.kineticRaf);
        state.kineticRaf = 0;
    }
    state.kineticVx = 0;
    state.kineticVy = 0;
    state.panHistory.length = 0;
}

function runKineticFrame(ts) {
    const dt = Math.max(0.001, Math.min(0.05, (ts - state.kineticLastTs) / 1000));
    state.kineticLastTs = ts;

    const prevL = viewportEl.scrollLeft;
    const prevT = viewportEl.scrollTop;
    viewportEl.scrollLeft += state.kineticVx * dt;
    viewportEl.scrollTop += state.kineticVy * dt;

    if (Math.abs(viewportEl.scrollLeft - prevL) < 0.05 && Math.abs(state.kineticVx * dt) > 0.3) state.kineticVx = 0;
    if (Math.abs(viewportEl.scrollTop - prevT) < 0.05 && Math.abs(state.kineticVy * dt) > 0.3) state.kineticVy = 0;

    const decay = Math.exp(-3.8 * dt);
    state.kineticVx *= decay;
    state.kineticVy *= decay;

    if (Math.hypot(state.kineticVx, state.kineticVy) > 12) {
        state.kineticRaf = requestAnimationFrame(runKineticFrame);
    } else {
        state.kineticRaf = 0;
    }
}

function applyLiveLayerTransform(factor, anchorClientX, anchorClientY, startScrollLeft, startScrollTop) {
    const rect = viewportEl.getBoundingClientRect();
    const ax = anchorClientX - rect.left + startScrollLeft;
    const ay = anchorClientY - rect.top + startScrollTop;
    const tx = ax * (1 - factor);
    const ty = ay * (1 - factor);
    pagesLayerEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${factor})`;
}

function isDragZoomTrigger(ev) {
    if (ev.button === 1 || (ev.buttons & 4)) return true;
    if (ev.pointerType === 'pen' && (ev.button === 2 || (ev.buttons & 2))) return true;
    if (state.tool === 'zoom' && ev.button === 0) return true;
    return false;
}

function beginDragZoom(ev) {
    stopKineticPan();
    state.fitMode = null;
    state.dragZoomActive = true;
    state.dragZoomPointerId = ev.pointerId;
    state.dragZoomStartScale = state.zoom;
    state.dragZoomLiveFactor = 1.0;
    state.dragZoomLastY = ev.clientY;
    state.dragZoomAnchorClientX = ev.clientX;
    state.dragZoomAnchorClientY = ev.clientY;
    state.dragZoomStartScrollLeft = viewportEl.scrollLeft;
    state.dragZoomStartScrollTop = viewportEl.scrollTop;
    try { viewportEl.setPointerCapture(ev.pointerId); } catch {}
}

function updateDragZoom(ev) {
    if (!state.dragZoomActive) return;
    const deltaY = Math.max(-120, Math.min(120, state.dragZoomLastY - ev.clientY));
    state.dragZoomLastY = ev.clientY;
    if (Math.abs(deltaY) < 0.1) return;

    const mult = Math.max(0.5, Math.min(2.0, 1 + deltaY / 500));
    const nextZoom = Math.max(0.35, Math.min(5.0, state.dragZoomStartScale * state.dragZoomLiveFactor * mult));
    state.dragZoomLiveFactor = nextZoom / state.dragZoomStartScale;

    applyLiveLayerTransform(
        state.dragZoomLiveFactor,
        state.dragZoomAnchorClientX,
        state.dragZoomAnchorClientY,
        state.dragZoomStartScrollLeft,
        state.dragZoomStartScrollTop
    );
}

function endDragZoom() {
    if (!state.dragZoomActive) return;
    const targetZoom = state.dragZoomStartScale * state.dragZoomLiveFactor;
    const ax = state.dragZoomAnchorClientX;
    const ay = state.dragZoomAnchorClientY;
    state.dragZoomActive = false;
    state.dragZoomPointerId = null;
    pagesLayerEl.style.transform = '';
    setZoomAnchored(targetZoom, ax, ay);
}

function commitWheelZoom() {
    state.wheelZoomCommitTimer = 0;
    if (!state.wheelZoomActive) return;
    const targetZoom = state.wheelZoomStartScale * state.wheelZoomLiveFactor;
    const ax = state.wheelZoomAnchorClientX;
    const ay = state.wheelZoomAnchorClientY;
    state.wheelZoomActive = false;
    pagesLayerEl.style.transform = '';
    setZoomAnchored(targetZoom, ax, ay);
}

viewportEl.addEventListener('contextmenu', (ev) => {
    if (state.dragZoomActive || ev.pointerType === 'pen') {
        ev.preventDefault();
    }
});

viewportEl.addEventListener('pointerdown', (ev) => {
    viewportEl.focus();
    themesPopoverEl.classList.add('hidden');
    gridPopoverEl.classList.add('hidden');

    if (isDragZoomTrigger(ev)) {
        ev.preventDefault();
        beginDragZoom(ev);
        return;
    }

    if (ev.pointerType === 'pen' && ((ev.buttons & 32) || ev.button === 5)) {
        if (state.tool !== 'eraser') {
            state.stylusEraserPrevTool = state.tool;
            selectTool('eraser');
        }
    }

    if (state.tool === 'hand' && ev.button === 0) {
        stopKineticPan();
        state.handDragging = true;
        state.handLastX = ev.clientX;
        state.handLastY = ev.clientY;
        viewportEl.classList.add('dragging');
        try { viewportEl.setPointerCapture(ev.pointerId); } catch {}
        ev.preventDefault();
    }
});

viewportEl.addEventListener('pointermove', (ev) => {
    if (!state.dragZoomActive && ev.pointerType === 'pen' && ((ev.buttons & 2) || (ev.buttons & 4))) {
        beginDragZoom(ev);
        return;
    }
    if (state.dragZoomActive) {
        if (ev.pointerType === 'pen' && state.tool !== 'zoom' && !((ev.buttons & 2) || (ev.buttons & 4))) {
            endDragZoom();
            return;
        }
        updateDragZoom(ev);
        return;
    }
    if (state.handDragging) {
        const dx = state.handLastX - ev.clientX;
        const dy = state.handLastY - ev.clientY;
        state.handLastX = ev.clientX;
        state.handLastY = ev.clientY;
        viewportEl.scrollLeft += dx;
        viewportEl.scrollTop += dy;
        const now = performance.now();
        state.panHistory.push({ dx, dy, t: now });
        while (state.panHistory.length > 24 || (state.panHistory.length && now - state.panHistory[0].t > 95)) {
            state.panHistory.shift();
        }
    }
});

function finishViewportPointer() {
    if (state.dragZoomActive) {
        endDragZoom();
    }
    if (state.handDragging) {
        state.handDragging = false;
        viewportEl.classList.remove('dragging');
        const now = performance.now();
        while (state.panHistory.length && now - state.panHistory[0].t > 95) state.panHistory.shift();
        if (state.panHistory.length >= 2) {
            let sx = 0; let sy = 0;
            for (const s of state.panHistory) { sx += s.dx; sy += s.dy; }
            const span = Math.max(0.012, (now - state.panHistory[0].t) / 1000);
            const vx = sx / span;
            const vy = sy / span;
            const spd = Math.hypot(vx, vy);
            if (spd > 80) {
                const cap = Math.min(1, 3600 / spd);
                state.kineticVx = vx * cap;
                state.kineticVy = vy * cap;
                state.kineticLastTs = now;
                state.kineticRaf = requestAnimationFrame(runKineticFrame);
            }
        }
    }
    if (state.stylusEraserPrevTool) {
        const prev = state.stylusEraserPrevTool;
        state.stylusEraserPrevTool = null;
        selectTool(prev);
    }
}

viewportEl.addEventListener('pointerup', finishViewportPointer);
viewportEl.addEventListener('pointercancel', finishViewportPointer);

// Smooth GPU-transform Ctrl+Wheel zoom (matches middle-drag zoom smoothness, single crisp re-raster after 110ms)
viewportEl.addEventListener('wheel', (ev) => {
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    stopKineticPan();
    state.fitMode = null;

    if (!state.wheelZoomActive) {
        state.wheelZoomActive = true;
        state.wheelZoomStartScale = state.zoom;
        state.wheelZoomLiveFactor = 1.0;
        state.wheelZoomAnchorClientX = ev.clientX;
        state.wheelZoomAnchorClientY = ev.clientY;
        state.wheelZoomStartScrollLeft = viewportEl.scrollLeft;
        state.wheelZoomStartScrollTop = viewportEl.scrollTop;
    }

    let dy = ev.deltaY;
    if (ev.deltaMode === WheelEvent.DOM_DELTA_LINE) dy *= 32;
    else if (ev.deltaMode === WheelEvent.DOM_DELTA_PAGE) dy *= 300;
    dy = Math.max(-220, Math.min(220, dy));

    const factor = Math.exp(-dy * 0.0014);
    const nextZoom = Math.max(0.35, Math.min(5.0, state.wheelZoomStartScale * state.wheelZoomLiveFactor * factor));
    state.wheelZoomLiveFactor = nextZoom / state.wheelZoomStartScale;

    applyLiveLayerTransform(
        state.wheelZoomLiveFactor,
        state.wheelZoomAnchorClientX,
        state.wheelZoomAnchorClientY,
        state.wheelZoomStartScrollLeft,
        state.wheelZoomStartScrollTop
    );

    if (state.wheelZoomCommitTimer) clearTimeout(state.wheelZoomCommitTimer);
    state.wheelZoomCommitTimer = setTimeout(commitWheelZoom, 110);
}, { passive: false });

// ============================================================================
// Page Ink Events (240Hz Coalesced Events + Mass-Spring Stabilizer + Shift Lines + Lasso)
// ============================================================================
function clientToPagePt(inkCanvas, clientX, clientY) {
    const r = inkCanvas.getBoundingClientRect();
    return {
        x: (clientX - r.left) / state.zoom,
        y: (clientY - r.top) / state.zoom,
    };
}

function pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x; const yi = poly[i].y;
        const xj = poly[j].x; const yj = poly[j].y;
        const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
            (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) || 1e-9) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function computeBoundsForStrokes(strokes) {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const s of strokes) {
        for (const p of s.points || []) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX, y: minY, w: Math.max(4, maxX - minX), h: Math.max(4, maxY - minY) };
}

function eraseAtPoint(pageNo, pt) {
    const pageData = ensurePageData(pageNo);
    const radius = ERASER_RADII[state.sizeKey] || 14.0;
    let changed = false;

    if (state.eraserMode === 'stroke') {
        const before = pageData.strokes.length;
        pageData.strokes = pageData.strokes.filter((s) => !strokeHitTest(s, pt.x, pt.y, radius));
        changed = pageData.strokes.length !== before;
    } else {
        const next = [];
        for (const s of pageData.strokes) {
            if (strokeHitTest(s, pt.x, pt.y, radius)) {
                next.push(...eraseStrokePartially(s, pt.x, pt.y, radius));
                changed = true;
            } else {
                next.push(s);
            }
        }
        pageData.strokes = next;
    }
    if (changed) {
        redrawPageInk(pageNo);
    }
    return changed;
}

function pumpLaserAnimation() {
    const now = performance.now();
    let anyAlive = false;
    for (const [pageNo, trails] of state.laserTrails.entries()) {
        const alive = trails.filter((t) => now - t.createdAt < 650);
        state.laserTrails.set(pageNo, alive);
        redrawPageInk(pageNo);
        if (alive.length > 0) anyAlive = true;
    }
    state.laserAnimId = anyAlive ? requestAnimationFrame(pumpLaserAnimation) : 0;
}

function attachPageInkEvents(pageNo, inkCanvas) {
    let eraserModifiedThisDrag = false;

    inkCanvas.addEventListener('pointerdown', (ev) => {
        if (isDragZoomTrigger(ev)) return;
        if (ev.button !== 0 && !(ev.pointerType === 'pen' && ((ev.buttons & 32) || ev.button === 5))) return;

        if (ev.pointerType === 'pen' && ((ev.buttons & 32) || ev.button === 5)) {
            if (state.tool !== 'eraser') {
                state.stylusEraserPrevTool = state.tool;
                selectTool('eraser');
            }
        }

        if (state.tool === 'hand' || state.tool === 'zoom') return;
        ev.stopPropagation();
        viewportEl.focus();
        setCurrentPage(pageNo);

        const pt = clientToPagePt(inkCanvas, ev.clientX, ev.clientY);

        if (state.tool === 'text') {
            openInlineTextInput(pageNo, inkCanvas, pt);
            return;
        }

        state.activePointerId = ev.pointerId;
        state.activePageNo = pageNo;
        try { inkCanvas.setPointerCapture(ev.pointerId); } catch {}

        if (state.tool === 'lasso') {
            // Check if dragging inside an existing lasso selection box
            if (state.selectedLasso && state.selectedLasso.pageNo === pageNo && state.selectedLasso.bounds) {
                const b = state.selectedLasso.bounds;
                if (pt.x >= b.x - 4 && pt.x <= b.x + b.w + 4 && pt.y >= b.y - 4 && pt.y <= b.y + b.h + 4) {
                    pushUndoSnapshot();
                    state.selectedLasso.dragging = true;
                    state.selectedLasso.lastPt = pt;
                    state.selectedLasso.moved = false;
                    return;
                }
            }
            state.selectedLasso = null;
            state.lassoPath = [pt];
            redrawPageInk(pageNo);
            return;
        }

        if (state.tool === 'eraser') {
            if (state.eKeyHeld) state.eKeyUsedErasing = true;
            pushUndoSnapshot();
            eraserModifiedThisDrag = eraseAtPoint(pageNo, pt);
            return;
        }

        if (state.tool === 'laser') {
            const trails = state.laserTrails.get(pageNo) || [];
            const trail = { createdAt: performance.now(), width: 3.2, points: [pt] };
            trails.push(trail);
            state.laserTrails.set(pageNo, trails);
            state.activeStroke = trail;
            if (!state.laserAnimId) state.laserAnimId = requestAnimationFrame(pumpLaserAnimation);
            return;
        }

        const baseW = getEffectiveBrushWidth();
        const pressure = ev.pointerType === 'pen' && ev.pressure > 0 ? Math.max(0.25, Math.min(1.5, ev.pressure * 1.35)) : 1.0;
        const w0 = state.tool === 'pen' ? baseW * pressure : baseW;

        state.shiftStartPt = ev.shiftKey ? pt : null;
        if (ev.shiftKey) {
            state.activeStroke = {
                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                tool: state.tool === 'highlighter' ? 'highlighter' : 'pen',
                color: state.colorHex,
                alpha: state.tool === 'highlighter' ? 0.38 : 1.0,
                width: baseW,
                lineStyle: state.tool === 'pen' ? state.penLineStyle : 'plain',
                points: [{ x: pt.x, y: pt.y, w: baseW }, { x: pt.x, y: pt.y, w: baseW }],
            };
        } else {
            const s0 = state.stabilizer.start(pt.x, pt.y);
            state.activeStroke = {
                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                tool: state.tool === 'highlighter' ? 'highlighter' : 'pen',
                color: state.colorHex,
                alpha: state.tool === 'highlighter' ? 0.38 : 1.0,
                width: baseW,
                lineStyle: state.tool === 'pen' ? state.penLineStyle : 'plain',
                points: [{ x: s0.x, y: s0.y, w: w0 }],
            };
        }
        redrawPageInk(pageNo);
    });

    inkCanvas.addEventListener('pointermove', (ev) => {
        if (state.activePointerId !== ev.pointerId || state.activePageNo !== pageNo) return;
        const events = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];

        if (state.tool === 'lasso') {
            if (state.selectedLasso && state.selectedLasso.dragging) {
                const pt = clientToPagePt(inkCanvas, ev.clientX, ev.clientY);
                const dx = pt.x - state.selectedLasso.lastPt.x;
                const dy = pt.y - state.selectedLasso.lastPt.y;
                state.selectedLasso.lastPt = pt;
                if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
                    state.selectedLasso.moved = true;
                    const pageData = ensurePageData(pageNo);
                    const movedStrokes = [];
                    for (const s of pageData.strokes) {
                        if (state.selectedLasso.strokeIds.has(s.id)) {
                            for (const p of s.points) {
                                p.x += dx;
                                p.y += dy;
                            }
                            movedStrokes.push(s);
                        }
                    }
                    state.selectedLasso.bounds = computeBoundsForStrokes(movedStrokes);
                    redrawPageInk(pageNo);
                }
                return;
            }
            if (state.lassoPath) {
                for (const ce of events) {
                    state.lassoPath.push(clientToPagePt(inkCanvas, ce.clientX, ce.clientY));
                }
                redrawPageInk(pageNo);
            }
            return;
        }

        if (state.tool === 'eraser') {
            for (const ce of events) {
                if (eraseAtPoint(pageNo, clientToPagePt(inkCanvas, ce.clientX, ce.clientY))) {
                    eraserModifiedThisDrag = true;
                }
            }
            return;
        }

        if (state.tool === 'laser' && state.activeStroke) {
            for (const ce of events) {
                state.activeStroke.points.push(clientToPagePt(inkCanvas, ce.clientX, ce.clientY));
                state.activeStroke.createdAt = performance.now();
            }
            redrawPageInk(pageNo);
            return;
        }

        if (!state.activeStroke) return;

        // Hold Shift -> crisp straight line (Pen) or straight highlight (Highlighter)
        if (ev.shiftKey) {
            const pt = clientToPagePt(inkCanvas, ev.clientX, ev.clientY);
            if (!state.shiftStartPt) {
                state.shiftStartPt = state.activeStroke.points[0] || pt;
            }
            const w = state.activeStroke.width;
            state.activeStroke.points = [
                { x: state.shiftStartPt.x, y: state.shiftStartPt.y, w },
                { x: pt.x, y: pt.y, w },
            ];
            redrawPageInk(pageNo);
            return;
        } else if (state.shiftStartPt) {
            state.shiftStartPt = null;
        }

        const baseW = state.activeStroke.width;
        for (const ce of events) {
            const pt = clientToPagePt(inkCanvas, ce.clientX, ce.clientY);
            const stepped = state.stabilizer.step(pt.x, pt.y);
            if (!stepped) continue;
            const pressure = ce.pointerType === 'pen' && ce.pressure > 0 ? Math.max(0.25, Math.min(1.5, ce.pressure * 1.35)) : 1.0;
            const w = state.tool === 'pen' ? baseW * pressure : baseW;
            state.activeStroke.points.push({ x: stepped.x, y: stepped.y, w });
        }
        redrawPageInk(pageNo);
    });

    const finalizeInkPointer = (ev) => {
        if (state.activePointerId !== ev.pointerId || state.activePageNo !== pageNo) return;
        state.activePointerId = null;

        if (state.tool === 'lasso') {
            if (state.selectedLasso && state.selectedLasso.dragging) {
                state.selectedLasso.dragging = false;
                if (state.selectedLasso.moved) {
                    triggerAutoSync();
                } else {
                    state.undoStack.pop();
                    updateUndoRedoButtons();
                }
                state.activePageNo = null;
                return;
            }
            const poly = state.lassoPath;
            state.lassoPath = null;
            state.activePageNo = null;
            if (poly && poly.length >= 3) {
                const pageData = ensurePageData(pageNo);
                const selected = pageData.strokes.filter((s) =>
                    (s.points || []).some((p) => pointInPolygon(p, poly))
                );
                if (selected.length) {
                    state.selectedLasso = {
                        pageNo,
                        strokeIds: new Set(selected.map((s) => s.id)),
                        bounds: computeBoundsForStrokes(selected),
                        dragging: false,
                        moved: false,
                        lastPt: null,
                    };
                }
            }
            redrawPageInk(pageNo);
            return;
        }

        if (state.tool === 'eraser') {
            if (eraserModifiedThisDrag) {
                triggerAutoSync();
            } else {
                state.undoStack.pop();
                updateUndoRedoButtons();
            }
            eraserModifiedThisDrag = false;
            state.activePageNo = null;
            if (state.stylusEraserPrevTool) {
                const prev = state.stylusEraserPrevTool;
                state.stylusEraserPrevTool = null;
                selectTool(prev);
            }
            return;
        }

        if (state.tool === 'laser') {
            state.activeStroke = null;
            state.activePageNo = null;
            return;
        }

        const stroke = state.activeStroke;
        const wasShiftLine = Boolean(state.shiftStartPt);
        state.activeStroke = null;
        state.activePageNo = null;
        state.shiftStartPt = null;

        if (stroke) {
            if (!wasShiftLine) {
                const pt = clientToPagePt(inkCanvas, ev.clientX, ev.clientY);
                const tail = state.stabilizer.finish(pt.x, pt.y);
                const lastW = stroke.points[stroke.points.length - 1]?.w || stroke.width;
                for (const tp of tail) stroke.points.push({ x: tp.x, y: tp.y, w: lastW });
            }
            if (stroke.points.length === 1) {
                stroke.points.push({ ...stroke.points[0] });
            }
            pushUndoSnapshot();
            ensurePageData(pageNo).strokes.push(stroke);
            redrawPageInk(pageNo);
            triggerAutoSync();
        }
    };

    inkCanvas.addEventListener('pointerup', finalizeInkPointer);
    inkCanvas.addEventListener('pointercancel', finalizeInkPointer);
}

function openInlineTextInput(pageNo, inkCanvas, pt) {
    const shell = state.pageShells.get(pageNo);
    if (!shell) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-text-input';
    input.style.left = `${pt.x * state.zoom}px`;
    input.style.top = `${pt.y * state.zoom}px`;
    shell.root.appendChild(input);
    input.focus();

    let committed = false;
    const commit = () => {
        if (committed) return;
        committed = true;
        const val = input.value.trim();
        input.remove();
        if (val) {
            pushUndoSnapshot();
            ensurePageData(pageNo).texts.push({
                id: `txt-${Date.now()}`,
                x: pt.x,
                y: pt.y,
                size: 14,
                font: 'Sans',
                color: state.colorHex,
                text: val,
            });
            redrawPageInk(pageNo);
            triggerAutoSync();
        }
        viewportEl.focus();
    };
    input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') { committed = true; input.remove(); viewportEl.focus(); }
    });
    input.addEventListener('blur', commit);
}

// ============================================================================
// Keyboard Shortcuts (Capture Phase for Ctrl++/Ctrl+-/Ctrl+0 & Ctrl+Shift+F)
// ============================================================================
window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    // Ctrl+Shift+F -> Full View
    if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        ev.stopPropagation();
        vscode.postMessage({ type: 'toggleFullView', enabled: !state.fullView });
        return;
    }

    // Undo / Redo / Zoom (intercept inside webview so VS Code UI never zooms)
    if (ev.ctrlKey && !ev.altKey) {
        const k = ev.key.toLowerCase();
        if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); ev.stopPropagation(); doUndo(); return; }
        if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); ev.stopPropagation(); doRedo(); return; }
        if (k === '=' || k === '+') { ev.preventDefault(); ev.stopPropagation(); state.fitMode = null; setZoomAnchored(state.zoom * 1.12); return; }
        if (k === '-') { ev.preventDefault(); ev.stopPropagation(); state.fitMode = null; setZoomAnchored(state.zoom / 1.12); return; }
        if (k === '0') { ev.preventDefault(); ev.stopPropagation(); state.fitMode = null; setZoomAnchored(1.25); return; }
        return;
    }

    // Delete selected Lasso strokes
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selectedLasso) {
        ev.preventDefault();
        const { pageNo, strokeIds } = state.selectedLasso;
        pushUndoSnapshot();
        const pageData = ensurePageData(pageNo);
        pageData.strokes = pageData.strokes.filter((s) => !strokeIds.has(s.id));
        state.selectedLasso = null;
        redrawPageInk(pageNo);
        triggerAutoSync();
        return;
    }

    if (ev.key === 'Escape') {
        themesPopoverEl.classList.add('hidden');
        gridPopoverEl.classList.add('hidden');
        if (state.tool === 'zoom') {
            selectTool(state.prevToolBeforeZoom || 'hand');
            return;
        }
        if (state.selectedLasso) {
            const p = state.selectedLasso.pageNo;
            state.selectedLasso = null;
            redrawPageInk(p);
            return;
        }
    }

    // Left sidebar keyboard navigation
    if (leftToolbarEl.contains(document.activeElement)) {
        const focusables = [...leftToolbarEl.querySelectorAll('button, .color-picker-wrap')];
        const idx = focusables.indexOf(document.activeElement);
        if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            focusables[(idx + 1) % focusables.length]?.focus();
            return;
        }
        if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            focusables[(idx - 1 + focusables.length) % focusables.length]?.focus();
            return;
        }
        if (ev.key === 'Escape') {
            ev.preventDefault();
            viewportEl.focus();
            return;
        }
        if (ev.key === 'Enter') {
            ev.preventDefault();
            document.activeElement.click();
            viewportEl.focus();
            return;
        }
    }

    if (ev.altKey || ev.metaKey) return;

    if (ev.key === 'F4') {
        ev.preventDefault();
        floatingToolboxEl.classList.toggle('hidden');
        return;
    }

    if (ev.key === 'ArrowLeft') { ev.preventDefault(); scrollToPage(state.currentPage - 1); return; }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); scrollToPage(state.currentPage + 1); return; }

    const low = ev.key.toLowerCase();
    if (low === 'p') { ev.preventDefault(); selectTool('pen', { focusSidebar: true }); return; }
    if (low === 'l') { ev.preventDefault(); selectTool('highlighter', { focusSidebar: true }); return; }
    if (low === 's') { ev.preventDefault(); selectTool('lasso'); return; }
    if (low === 'h') { ev.preventDefault(); selectTool('hand'); return; }
    if (low === 'z') {
        ev.preventDefault();
        selectTool(state.tool === 'zoom' ? (state.prevToolBeforeZoom || 'hand') : 'zoom');
        return;
    }
    if (low === 'g') { ev.preventDefault(); setGridEnabled(!state.gridEnabled, true); return; }
    if (low === 'w') { ev.preventDefault(); toggleFitWidthOrPage(); return; }
    if (low === 't') { ev.preventDefault(); cycleQuickTheme(); return; }

    // Dual E: tap toggles Eraser <-> previous tool; hold = temporary Eraser
    if (low === 'e') {
        ev.preventDefault();
        if (!state.eKeyHeld) {
            state.eKeyHeld = true;
            state.eKeyDownAt = performance.now();
            state.eKeyWasAlreadyEraser = state.tool === 'eraser';
            state.eKeyPrevTool = state.tool;
            if (state.tool !== 'eraser') state.lastNonEraserTool = state.tool;
            state.eKeyUsedErasing = false;
            selectTool('eraser');
        }
        return;
    }

    if (ev.code === 'Space') {
        ev.preventDefault();
        if (!state.spaceHeld) {
            state.spaceHeld = true;
            state.spacePrevTool = state.tool;
            if (state.tool !== 'hand') selectTool('hand');
        }
        return;
    }

    if (/^[0-9]$/.test(ev.key)) {
        const idx = ev.key === '0' ? 9 : Number(ev.key) - 1;
        const theme = getActiveTheme();
        if (idx < theme.palette.length) {
            state.colorIndex = idx;
            state.colorHex = theme.palette[idx].hex;
            rebuildDynamicPalette();
            updateReticleStyle();
        }
    }
}, true);

window.addEventListener('keyup', (ev) => {
    if (ev.code === 'Space' && state.spaceHeld) {
        state.spaceHeld = false;
        selectTool(state.spacePrevTool);
        return;
    }
    if (ev.key.toLowerCase() === 'e' && state.eKeyHeld) {
        const heldMs = performance.now() - state.eKeyDownAt;
        const wasHold = state.eKeyUsedErasing || heldMs >= 240;
        const wasAlreadyEraser = state.eKeyWasAlreadyEraser;
        state.eKeyHeld = false;
        state.eKeyUsedErasing = false;
        state.eKeyWasAlreadyEraser = false;
        if (wasHold) {
            selectTool(state.eKeyPrevTool);
            viewportEl.focus();
        } else if (wasAlreadyEraser) {
            selectTool(state.lastNonEraserTool || 'pen');
            viewportEl.focus();
        } else {
            selectTool('eraser', { focusSidebar: true });
        }
    }
});

function doUndo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(snapshotAnnotations());
    state.pagesAnnotations = state.undoStack.pop();
    state.selectedLasso = null;
    updateUndoRedoButtons();
    redrawAllInk();
    triggerAutoSync();
}

function doRedo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(snapshotAnnotations());
    state.pagesAnnotations = state.redoStack.pop();
    state.selectedLasso = null;
    updateUndoRedoButtons();
    redrawAllInk();
    triggerAutoSync();
}

// ============================================================================
// Wire Toolbar Controls & Extension IPC
// ============================================================================
document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
        const t = btn.dataset.tool;
        selectTool(t, { focusSidebar: t === 'pen' || t === 'eraser' || t === 'highlighter' });
    });
});
document.querySelectorAll('.size-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectSize(btn.dataset.size));
});
document.getElementById('penStyleSelect').addEventListener('change', (e) => {
    state.penLineStyle = e.target.value;
    selectTool('pen');
});
document.getElementById('eraserModeSelect').addEventListener('change', (e) => {
    state.eraserMode = e.target.value;
    selectTool('eraser');
});
customColorInputEl.addEventListener('input', (e) => {
    state.colorIndex = -1;
    state.colorHex = e.target.value;
    rebuildDynamicPalette();
    updateReticleStyle();
});

btnUndo.addEventListener('click', doUndo);
btnRedo.addEventListener('click', doRedo);
document.getElementById('btnPrevPage').addEventListener('click', () => scrollToPage(state.currentPage - 1));
document.getElementById('btnNextPage').addEventListener('click', () => scrollToPage(state.currentPage + 1));
document.getElementById('btnFitToggle').addEventListener('click', toggleFitWidthOrPage);
document.getElementById('btnZoom100').addEventListener('click', () => { state.fitMode = null; setZoomAnchored(1.25); });
document.getElementById('btnZoomFit').addEventListener('click', toggleFitWidthOrPage);
document.getElementById('btnZoomOut').addEventListener('click', () => { state.fitMode = null; setZoomAnchored(state.zoom / 1.15); });
document.getElementById('btnZoomIn').addEventListener('click', () => { state.fitMode = null; setZoomAnchored(state.zoom * 1.15); });
document.getElementById('btnFloatingToolbox').addEventListener('click', () => floatingToolboxEl.classList.toggle('hidden'));
document.getElementById('btnFullView').addEventListener('click', () => {
    vscode.postMessage({ type: 'toggleFullView', enabled: !state.fullView });
});

btnMoreThemes.addEventListener('click', (e) => {
    e.stopPropagation();
    gridPopoverEl.classList.add('hidden');
    rebuildThemesPopover();
    const r = btnMoreThemes.getBoundingClientRect();
    themesPopoverEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 340, r.left - 120))}px`;
    themesPopoverEl.classList.toggle('hidden');
});

btnGridToggle.addEventListener('click', () => setGridEnabled(!state.gridEnabled, true));
btnGridPopover.addEventListener('click', (e) => {
    e.stopPropagation();
    themesPopoverEl.classList.add('hidden');
    const r = btnGridPopover.getBoundingClientRect();
    gridPopoverEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 230, r.left - 100))}px`;
    gridPopoverEl.classList.toggle('hidden');
});
gridOpacitySliderEl.addEventListener('input', (e) => {
    setGridOpacity(Number(e.target.value) / 100, true);
});

document.addEventListener('click', (e) => {
    if (!themesPopoverEl.contains(e.target) && e.target !== btnMoreThemes) {
        themesPopoverEl.classList.add('hidden');
    }
    if (!gridPopoverEl.contains(e.target) && e.target !== btnGridPopover) {
        gridPopoverEl.classList.add('hidden');
    }
});

window.addEventListener('message', async (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'initDocument') {
        state.isPdfBacked = Boolean(msg.isPdfBacked);
        state.pagesAnnotations = (msg.initialAnnotations && msg.initialAnnotations.pages) || {};
        if (Array.isArray(msg.quickSlots) && msg.quickSlots.length === 5) {
            state.quickSlots = msg.quickSlots;
        }
        if (typeof msg.gridEnabled === 'boolean') state.gridEnabled = msg.gridEnabled;
        if (typeof msg.gridOpacity === 'number') state.gridOpacity = Math.max(0.05, Math.min(1, msg.gridOpacity));
        syncGridUI();
        applyTheme(msg.activeThemeId || 'firefox-sepia', false);
        selectTool('hand');
        if (msg.pdfBase64) {
            await loadPdfFromBase64(msg.pdfBase64);
        }
        syncBadgeEl.textContent = state.isPdfBacked ? 'PDF Ready' : 'Blank';
    } else if (msg.type === 'syncStatus') {
        if (msg.ok) {
            syncBadgeEl.textContent = 'Synced (.xopp + PDF)';
            syncBadgeEl.className = 'sync-badge ok';
        } else {
            syncBadgeEl.textContent = `Sync err: ${msg.error || 'failed'}`;
            syncBadgeEl.className = 'sync-badge err';
        }
    } else if (msg.type === 'setFullView') {
        state.fullView = Boolean(msg.enabled);
        rootEl.classList.toggle('full-view', state.fullView);
    } else if (msg.type === 'zoomCommand') {
        state.fitMode = null;
        if (msg.action === 'in') setZoomAnchored(state.zoom * 1.12);
        else if (msg.action === 'out') setZoomAnchored(state.zoom / 1.12);
        else if (msg.action === 'reset') setZoomAnchored(1.25);
    }
});

// Signal extension host we are ready
vscode.postMessage({ type: 'ready' });
