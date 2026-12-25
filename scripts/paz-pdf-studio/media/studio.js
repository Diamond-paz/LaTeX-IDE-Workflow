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
    buildShapePoints,
    renderPageInk,
} from './inkEngine.js';

const vscode = acquireVsCodeApi();
const { pdfJsUri, pdfWorkerUri } = window.__STUDIO_CONFIG__;

const PEN_SIZES = { fine: 0.85, medium: 1.45, thick: 2.55 };
const HL_SIZES = { fine: 6.0, medium: 12.0, thick: 20.0 };
const ERASER_RADII = { fine: 6.0, medium: 14.0, thick: 26.0 };
const MAX_CACHED_PDF_PAGES = 64;

const state = {
    pdfDoc: null,
    totalPages: 0,
    currentPage: 1,
    zoom: 1.25,
    pageDims: [],
    pagesAnnotations: {}, // { [pageNo]: { strokes: [], texts: [] } }
    undoStack: [],
    redoStack: [],
    isPdfBacked: false,
    hasModified: false,

    // Tool state (Default: Hand tool, default pen color: adaptive black #000000)
    tool: 'hand',
    sizeKey: 'medium',
    colorIndex: 0,
    colorHex: '#000000',
    penLineStyle: 'plain',
    eraserMode: 'stroke',
    shapeType: '',

    // Theme state
    activeThemeId: 'original-white',
    quickSlots: ['dracula', 'catppuccin-mocha', 'nord-dark', 'obsidian-dark', 'firefox-sepia'],
    fullView: false,

    // Page shells & 64-page LRU rendered cache
    pageShells: new Map(),
    renderedOrder: [],
    renderTokens: new Map(),

    // Live drawing / laser / stylus state
    stabilizer: new MassSpringStabilizer(),
    activeStroke: null,
    activePageNo: null,
    activePointerId: null,
    shapeOrigin: null,
    laserTrails: new Map(),
    laserAnimId: 0,

    // Temporary hold tools (Space -> Hand, Stylus Btn 1 / Huion 'E' hold -> Eraser)
    spaceHeld: false,
    spacePrevTool: 'hand',
    eKeyHeld: false,
    eKeyDownAt: 0,
    eKeyPrevTool: 'hand',
    eKeyUsedErasing: false,
    stylusEraserPrevTool: null,

    // Okular kinetic Hand drag + continuous deferred-raster Middle-Drag / Stylus Btn 2 zoom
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

function redrawPageInk(pageNo) {
    const shell = state.pageShells.get(pageNo);
    if (!shell) return;
    const ctx = shell.inkCanvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const active = state.activePageNo === pageNo ? state.activeStroke : null;
    const trails = state.laserTrails.get(pageNo) || [];
    renderPageInk(ctx, state.zoom * dpr, state.pagesAnnotations[pageNo], getActiveTheme(), active, trails);
}

function redrawAllInk() {
    for (const pageNo of state.pageShells.keys()) {
        redrawPageInk(pageNo);
    }
}

// ============================================================================
// Dynamic Theme Engine + Dynamic Left-Sidebar Palette
// ============================================================================
function rebuildThemeSwatches() {
    themeSwatchesEl.innerHTML = '';
    const slotIds = ['original-white', ...state.quickSlots];
    for (const id of slotIds) {
        const t = findThemeById(id);
        const btn = document.createElement('button');
        btn.className = 'theme-swatch-btn' + (t.id === state.activeThemeId ? ' active' : '');
        btn.style.background = t.bg;
        btn.title = `Theme: ${t.name} (T to cycle)`;
        const dot = document.createElement('span');
        dot.className = 'theme-swatch-dot';
        dot.style.background = t.fg;
        btn.appendChild(dot);
        btn.addEventListener('click', () => applyTheme(t.id, true));
        themeSwatchesEl.appendChild(btn);
    }
}

function rebuildThemesPopover() {
    themesPopoverEl.innerHTML = '';
    let lastCat = '';
    for (const t of STUDIO_THEMES) {
        if (t.category !== lastCat) {
            lastCat = t.category;
            const catEl = document.createElement('div');
            catEl.className = 'pop-cat';
            catEl.textContent = lastCat;
            themesPopoverEl.appendChild(catEl);
        }
        const row = document.createElement('div');
        row.className = 'pop-row';

        const applyBtn = document.createElement('button');
        applyBtn.className = 'pop-apply';
        const sw = document.createElement('span');
        sw.className = 'theme-swatch-btn';
        sw.style.background = t.bg;
        const dot = document.createElement('span');
        dot.className = 'theme-swatch-dot';
        dot.style.background = t.fg;
        sw.appendChild(dot);
        const lbl = document.createElement('span');
        lbl.textContent = t.name + (t.id === state.activeThemeId ? ' ✓' : '');
        applyBtn.appendChild(sw);
        applyBtn.appendChild(lbl);
        applyBtn.addEventListener('click', () => {
            themesPopoverEl.classList.add('hidden');
            applyTheme(t.id, true);
        });
        row.appendChild(applyBtn);

        if (t.id !== 'original-white') {
            for (let s = 0; s < 5; s++) {
                const pin = document.createElement('button');
                pin.className = 'pop-pin' + (state.quickSlots[s] === t.id ? ' pinned' : '');
                pin.textContent = String(s + 1);
                pin.title = `Pin "${t.name}" to quick slot ${s + 1}`;
                pin.addEventListener('click', () => {
                    state.quickSlots[s] = t.id;
                    vscode.postMessage({ type: 'saveThemeState', activeThemeId: t.id, quickSlots: state.quickSlots });
                    themesPopoverEl.classList.add('hidden');
                    applyTheme(t.id, true);
                });
                row.appendChild(pin);
            }
        }
        themesPopoverEl.appendChild(row);
    }
}

function rebuildDynamicPalette() {
    const theme = getActiveTheme();
    colorPaletteGroupEl.innerHTML = '';

    // Dynamically remap active color if user was on a palette index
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
            // Adaptive black: split swatch showing paper black + dark-mode fg ink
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

    // Re-bake visible/cached PDF pages with new theme LUT + redraw adaptive strokes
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
// Tool Selection, Left-Sidebar Keyboard Focus & Always-Visible GPU Reticle
// ============================================================================
function selectTool(toolName, { focusSidebar = false } = {}) {
    state.tool = toolName;
    document.querySelectorAll('.tool-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tool === toolName);
    });
    viewportEl.className = `tool-${toolName}`;
    updateReticleStyle();

    if (focusSidebar && (toolName === 'pen' || toolName === 'eraser' || toolName === 'highlighter')) {
        const activeSize = leftToolbarEl.querySelector('.size-btn.active') || leftToolbarEl.querySelector('button');
        if (activeSize) activeSize.focus();
    } else if (toolName === 'hand') {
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

window.addEventListener('pointermove', (ev) => {
    const show = (state.tool === 'eraser' || state.tool === 'highlighter' || state.tool === 'pen' || state.tool === 'laser') &&
        !state.dragZoomActive && !state.handDragging;
    const overViewport = ev.target && viewportEl.contains(ev.target);
    if (show && overViewport) {
        reticleEl.classList.remove('hidden');
        reticleEl.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY}px, 0)`;
    } else {
        reticleEl.classList.add('hidden');
    }
}, { capture: true, passive: true });

// ============================================================================
// High-Resource PDF.js Renderer (64-Page LRU Cache + 512px Preload + 2x HiDPI)
// ============================================================================
function markCacheUse(pageNo) {
    const idx = state.renderedOrder.indexOf(pageNo);
    if (idx !== -1) state.renderedOrder.splice(idx, 1);
    state.renderedOrder.push(pageNo);

    while (state.renderedOrder.length > MAX_CACHED_PDF_PAGES) {
        const evictNo = state.renderedOrder.shift();
        const shell = state.pageShells.get(evictNo);
        if (shell && !shell.isVisible) {
            shell.pdfCanvas.width = 1;
            shell.pdfCanvas.height = 1;
            shell.renderedZoom = 0;
            shell.renderedThemeId = null;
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

    const token = (state.renderTokens.get(pageNo) || 0) + 1;
    state.renderTokens.set(pageNo, token);

    const page = await state.pdfDoc.getPage(pageNo);
    if (state.renderTokens.get(pageNo) !== token) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const viewport = page.getViewport({ scale: state.zoom * dpr });

    const canvas = shell.pdfCanvas;
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    if (state.renderTokens.get(pageNo) !== token) return;

    if (theme.enabled) {
        bakeThemeOnCanvas(ctx, canvas.width, canvas.height, theme);
    }

    shell.renderedZoom = state.zoom;
    shell.renderedThemeId = theme.id;
    markCacheUse(pageNo);
}

function resizeAllPageShells() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let p = 1; p <= state.totalPages; p++) {
        const shell = state.pageShells.get(p);
        const dim = state.pageDims[p - 1];
        if (!shell || !dim) continue;

        const cssW = Math.round(dim.width * state.zoom);
        const cssH = Math.round(dim.height * state.zoom);
        shell.root.style.width = `${cssW}px`;
        shell.root.style.height = `${cssH}px`;

        shell.inkCanvas.width = Math.max(1, Math.round(cssW * dpr));
        shell.inkCanvas.height = Math.max(1, Math.round(cssH * dpr));

        if (shell.isVisible) {
            renderPdfPage(p);
        }
        redrawPageInk(p);
    }
    updateReticleStyle();
}

async function loadPdfFromBase64(pdfBase64) {
    if (!pdfjsLib) {
        pdfjsLib = await import(pdfJsUri);
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUri;
    }

    const bin = atob(pdfBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    state.pdfDoc = await loadingTask.promise;
    state.totalPages = state.pdfDoc.numPages;
    state.pageDims = [];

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

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let p = 1; p <= state.totalPages; p++) {
        const pg = await state.pdfDoc.getPage(p);
        const vp = pg.getViewport({ scale: 1.0 });
        state.pageDims.push({ width: vp.width, height: vp.height });

        const shellEl = document.createElement('div');
        shellEl.className = 'pdf-page-shell' + (p === 1 ? ' selected' : '');
        shellEl.dataset.pageNo = String(p);
        shellEl.style.width = `${Math.round(vp.width * state.zoom)}px`;
        shellEl.style.height = `${Math.round(vp.height * state.zoom)}px`;

        const pdfCanvas = document.createElement('canvas');
        pdfCanvas.className = 'pdf-canvas';
        const inkCanvas = document.createElement('canvas');
        inkCanvas.className = 'ink-canvas';
        inkCanvas.width = Math.max(1, Math.round(vp.width * state.zoom * dpr));
        inkCanvas.height = Math.max(1, Math.round(vp.height * state.zoom * dpr));

        shellEl.appendChild(pdfCanvas);
        shellEl.appendChild(inkCanvas);
        pagesLayerEl.appendChild(shellEl);

        const shell = { root: shellEl, pdfCanvas, inkCanvas, isVisible: p <= 3, renderedZoom: 0, renderedThemeId: null };
        state.pageShells.set(p, shell);
        attachPageInkEvents(p, inkCanvas);
        observer.observe(shellEl);
        redrawPageInk(p);
    }

    setCurrentPage(1);
    fitZoomToWidth();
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
}

function fitZoomToWidth() {
    if (!state.pageDims.length) return;
    const avail = Math.max(300, viewportEl.clientWidth - 64);
    const target = Math.max(0.5, Math.min(2.5, avail / state.pageDims[0].width));
    state.zoom = target;
    resizeAllPageShells();
}

// ============================================================================
// Okular Smooth Kinetic Hand Panning + Deferred-Raster Middle-Drag Zoom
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

function isDragZoomTrigger(ev) {
    // Physical middle mouse button (1), Stylus Button 2 middle (buttons & 4), OR Huion factory Button 2 (pen right-click button 2 / buttons & 2)
    if (ev.button === 1 || (ev.buttons & 4)) return true;
    if (ev.pointerType === 'pen' && (ev.button === 2 || (ev.buttons & 2))) return true;
    return false;
}

function beginDragZoom(ev) {
    stopKineticPan();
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
    const deltaY = state.dragZoomLastY - ev.clientY;
    state.dragZoomLastY = ev.clientY;
    if (Math.abs(deltaY) < 0.1) return;

    const mult = Math.max(0.5, Math.min(2.0, 1 + deltaY / 500));
    const nextZoom = Math.max(0.35, Math.min(5.0, state.dragZoomStartScale * state.dragZoomLiveFactor * mult));
    state.dragZoomLiveFactor = nextZoom / state.dragZoomStartScale;

    const rect = viewportEl.getBoundingClientRect();
    const ax = state.dragZoomAnchorClientX - rect.left + state.dragZoomStartScrollLeft;
    const ay = state.dragZoomAnchorClientY - rect.top + state.dragZoomStartScrollTop;
    const tx = ax * (1 - state.dragZoomLiveFactor);
    const ty = ay * (1 - state.dragZoomLiveFactor);
    pagesLayerEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${state.dragZoomLiveFactor})`;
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

viewportEl.addEventListener('contextmenu', (ev) => {
    if (state.dragZoomActive || ev.pointerType === 'pen') {
        ev.preventDefault();
    }
});

viewportEl.addEventListener('pointerdown', (ev) => {
    viewportEl.focus();
    themesPopoverEl.classList.add('hidden');

    if (isDragZoomTrigger(ev)) {
        ev.preventDefault();
        beginDragZoom(ev);
        return;
    }

    // Native stylus eraser button (buttons & 32 || button === 5)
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
    // Support Huion Button 2 hover-hold drag-zoom even without tip contact
    if (!state.dragZoomActive && ev.pointerType === 'pen' && ((ev.buttons & 2) || (ev.buttons & 4))) {
        beginDragZoom(ev);
        return;
    }
    if (state.dragZoomActive) {
        if (ev.pointerType === 'pen' && !((ev.buttons & 2) || (ev.buttons & 4))) {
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

viewportEl.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey) {
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.1 : 1 / 1.1;
        setZoomAnchored(state.zoom * factor, ev.clientX, ev.clientY);
    }
}, { passive: false });

// ============================================================================
// Page Ink Events (240Hz Coalesced Events + Mass-Spring Stabilizer)
// ============================================================================
function clientToPagePt(inkCanvas, clientX, clientY) {
    const r = inkCanvas.getBoundingClientRect();
    return {
        x: (clientX - r.left) / state.zoom,
        y: (clientY - r.top) / state.zoom,
    };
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

        // Native stylus eraser overrides current tool temporarily
        if (ev.pointerType === 'pen' && ((ev.buttons & 32) || ev.button === 5)) {
            if (state.tool !== 'eraser') {
                state.stylusEraserPrevTool = state.tool;
                selectTool('eraser');
            }
        }

        if (state.tool === 'hand') return;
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

        if (state.shapeType) {
            state.shapeOrigin = pt;
            state.activeStroke = {
                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                tool: state.tool === 'highlighter' ? 'highlighter' : 'pen',
                color: state.colorHex,
                alpha: state.tool === 'highlighter' ? 0.38 : 1.0,
                width: baseW,
                lineStyle: state.tool === 'pen' ? state.penLineStyle : 'plain',
                points: [pt, pt],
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

        if (state.shapeType && state.shapeOrigin) {
            const pt = clientToPagePt(inkCanvas, ev.clientX, ev.clientY);
            state.activeStroke.points = buildShapePoints(
                state.shapeType, state.shapeOrigin.x, state.shapeOrigin.y, pt.x, pt.y,
                state.activeStroke.width, ev.shiftKey
            );
            redrawPageInk(pageNo);
            return;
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
        state.activeStroke = null;
        state.activePageNo = null;
        state.shapeOrigin = null;

        if (stroke) {
            if (!state.shapeType) {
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
// Keyboard Shortcuts, Left-Sidebar Arrow Navigation & Huion 'E' Hold Support
// ============================================================================
window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    // Ctrl+Shift+F -> Full View
    if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        vscode.postMessage({ type: 'toggleFullView', enabled: !state.fullView });
        return;
    }

    // Undo / Redo / Zoom
    if (ev.ctrlKey && !ev.altKey) {
        const k = ev.key.toLowerCase();
        if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); doUndo(); return; }
        if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); doRedo(); return; }
        if (k === '=' || k === '+') { ev.preventDefault(); setZoomAnchored(state.zoom * 1.12); return; }
        if (k === '-') { ev.preventDefault(); setZoomAnchored(state.zoom / 1.12); return; }
        if (k === '0') { ev.preventDefault(); setZoomAnchored(1.25); return; }
        return;
    }

    // Left sidebar keyboard navigation (ArrowUp/Down, Enter/Escape -> canvas)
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

    const low = ev.key.toLowerCase();
    if (low === 'p') { ev.preventDefault(); selectTool('pen', { focusSidebar: true }); return; }
    if (low === 'l') { ev.preventDefault(); selectTool('highlighter', { focusSidebar: true }); return; }
    if (low === 'h') { ev.preventDefault(); selectTool('hand'); return; }
    if (low === 't') { ev.preventDefault(); cycleQuickTheme(); return; }

    // Dual E: quick tap (<240ms) -> Eraser + focus left sidebar; hold (>=240ms / erasing) -> Huion Btn 1 temp Eraser
    if (low === 'e') {
        ev.preventDefault();
        if (!state.eKeyHeld) {
            state.eKeyHeld = true;
            state.eKeyDownAt = performance.now();
            state.eKeyPrevTool = state.tool;
            state.eKeyUsedErasing = false;
            selectTool('eraser');
        }
        return;
    }

    // Hold Spacebar -> 0ms Temporary Hand tool
    if (ev.code === 'Space') {
        ev.preventDefault();
        if (!state.spaceHeld) {
            state.spaceHeld = true;
            state.spacePrevTool = state.tool;
            if (state.tool !== 'hand') selectTool('hand');
        }
        return;
    }

    // Number keys 1..9, 0 -> dynamic palette colors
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
});

window.addEventListener('keyup', (ev) => {
    if (ev.code === 'Space' && state.spaceHeld) {
        state.spaceHeld = false;
        selectTool(state.spacePrevTool);
        return;
    }
    if (ev.key.toLowerCase() === 'e' && state.eKeyHeld) {
        const heldMs = performance.now() - state.eKeyDownAt;
        const wasHold = state.eKeyUsedErasing || heldMs >= 240;
        state.eKeyHeld = false;
        state.eKeyUsedErasing = false;
        if (wasHold) {
            selectTool(state.eKeyPrevTool);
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
    updateUndoRedoButtons();
    redrawAllInk();
    triggerAutoSync();
}

function doRedo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(snapshotAnnotations());
    state.pagesAnnotations = state.redoStack.pop();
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
document.getElementById('shapeSelect').addEventListener('change', (e) => {
    state.shapeType = e.target.value;
    if (state.shapeType && state.tool !== 'pen' && state.tool !== 'highlighter') {
        selectTool('pen');
    }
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
document.getElementById('btnZoom100').addEventListener('click', () => setZoomAnchored(1.25));
document.getElementById('btnZoomFit').addEventListener('click', fitZoomToWidth);
document.getElementById('btnZoomOut').addEventListener('click', () => setZoomAnchored(state.zoom / 1.15));
document.getElementById('btnZoomIn').addEventListener('click', () => setZoomAnchored(state.zoom * 1.15));
document.getElementById('btnFloatingToolbox').addEventListener('click', () => floatingToolboxEl.classList.toggle('hidden'));
document.getElementById('btnFullView').addEventListener('click', () => {
    vscode.postMessage({ type: 'toggleFullView', enabled: !state.fullView });
});
document.getElementById('btnMoreThemes').addEventListener('click', (e) => {
    e.stopPropagation();
    rebuildThemesPopover();
    themesPopoverEl.classList.toggle('hidden');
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
        applyTheme(msg.activeThemeId || 'original-white', false);
        selectTool('hand'); // Default active tool on launch: Hand; default pen color: adaptive black!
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
    }
});

// Signal extension host we are ready
vscode.postMessage({ type: 'ready' });
