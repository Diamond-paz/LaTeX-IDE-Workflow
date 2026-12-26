/* ==========================================================================
   doq-stylus.js — Deterministic Stylus State Machine, Complete Webview
   Context-Menu Suppression, Live Pointer Readout & Hotkey Profiles Modal
   for LaTeX Workshop PDF Reader (Independent localStorage config)
   ========================================================================== */

const STORAGE_KEY = 'doq-stylus-profiles-v1';

const TRIGGERS = [
  { key: 'btn1Tap',       label: 'Button 1 — Tap' },
  { key: 'btn1DoubleTap', label: 'Button 1 — Double-Tap' },
  { key: 'btn1Hold',      label: 'Button 1 — Hold' },
  { key: 'btn2Tap',       label: 'Button 2 — Tap' },
  { key: 'btn2DoubleTap', label: 'Button 2 — Double-Tap' },
  { key: 'btn2Hold',      label: 'Button 2 — Hold' },
  { key: 'btn3Tap',       label: 'Button 3 — Tap' },
  { key: 'btn3Hold',      label: 'Button 3 — Hold' },
  { key: 'eraserTail',    label: 'Eraser Tail (Hardware)' },
  { key: 'spaceBtn1',     label: 'Space + Button 1' },
  { key: 'spaceBtn2',     label: 'Space + Button 2' },
];

const ACTIONS = [
  { key: 'none',                  label: 'None' },
  { key: 'toggle_pen_eraser',     label: 'Toggle Pen ↔ Eraser' },
  { key: 'toggle_selection_prev', label: 'Toggle Selection ↔ Previous' },
  { key: 'temp_eraser_hold',      label: 'Temporary Eraser (Hold)' },
  { key: 'temp_selection_hold',   label: 'Temporary Selection (Hold)' },
  { key: 'hand_hold',             label: 'Hand / Pan (Hold)' },
  { key: 'hand_toggle',           label: 'Hand / Pan (Toggle)' },
  { key: 'undo',                  label: 'Undo (Ctrl+Z)' },
  { key: 'redo',                  label: 'Redo (Ctrl+Y)' },
  { key: 'drag_zoom',             label: 'Drag Zoom' },
  { key: 'tool_pen',              label: 'Pen' },
  { key: 'tool_eraser',           label: 'Eraser' },
  { key: 'tool_highlighter',      label: 'Highlighter' },
  { key: 'tool_draw_shape',       label: 'Draw Shape (Line)' },
  { key: 'prev_page',             label: 'Previous Page' },
  { key: 'next_page',             label: 'Next Page' },
];

function makeDefaultProfile(name = 'Default') {
  return {
    name,
    bindings: {
      btn1Tap: 'toggle_pen_eraser',
      btn1DoubleTap: 'undo',
      btn1Hold: 'temp_eraser_hold',
      btn2Tap: 'toggle_selection_prev',
      btn2DoubleTap: 'redo',
      btn2Hold: 'temp_selection_hold',
      btn3Tap: 'none',
      btn3Hold: 'none',
      eraserTail: 'temp_eraser_hold',
      spaceBtn1: 'drag_zoom',
      spaceBtn2: 'drag_zoom',
    },
  };
}

function loadConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && Array.isArray(raw.profiles) && raw.profiles.length > 0) {
      return {
        holdMs: Math.max(50, Math.min(1000, Number(raw.holdMs) || 200)),
        doubleTapMs: Math.max(80, Math.min(600, Number(raw.doubleTapMs) || 240)),
        dragPx: Math.max(1, Math.min(24, Number(raw.dragPx) || 4)),
        activeProfile: String(raw.activeProfile || raw.profiles[0].name),
        profiles: raw.profiles.map((p) => ({
          name: String(p.name || 'Default'),
          bindings: { ...makeDefaultProfile().bindings, ...(p.bindings || {}) },
        })),
      };
    }
  } catch (_) { /* ignore */ }
  return {
    holdMs: 200,
    doubleTapMs: 240,
    dragPx: 4,
    activeProfile: 'Default',
    profiles: [makeDefaultProfile('Default')],
  };
}

const config = loadConfig();

function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (_) { /* ignore */ }
}

function getActiveProfile() {
  return config.profiles.find((p) => p.name === config.activeProfile) || config.profiles[0];
}

function getToolSnapshot() {
  const ink = window.__doqInkApi?.getActiveState?.();
  if (ink && ink.inkModeActive) {
    return { kind: 'ink', tool: ink.currentTool || 'pen' };
  }
  const cursorTool = window.__doqNavApi?.getActiveCursorTool?.() ?? 1;
  return { kind: 'cursor', tool: cursorTool === 0 ? 'select' : 'hand' };
}

function applyToolSnapshot(snap) {
  if (!snap) return;
  if (snap.kind === 'ink') {
    window.__doqInkApi?.setTool?.(snap.tool || 'pen', false);
  } else {
    window.__doqNavApi?.switchCursorToolAndExitInk?.(snap.tool === 'select' ? 0 : 1, null);
  }
}

function describeTool(snap = getToolSnapshot()) {
  if (snap.kind === 'ink') {
    return snap.tool === 'highlighter' ? 'Highlighter' : snap.tool === 'eraser' ? 'Eraser' : 'Pen';
  }
  return snap.tool === 'select' ? 'Text Selection' : 'Hand';
}

let lastNonSelectSnap = { kind: 'cursor', tool: 'hand' };
let captureActive = false;
const liveInfo = {
  pointerType: 'none yet',
  lastEvent: 'Waiting for stylus / mouse input…',
  pressure: '0.00',
  activeTool: 'Hand',
};

function updateLiveReadoutDOM() {
  const modal = document.getElementById('doqStylusModal');
  if (!modal || modal.hidden) return;
  const set = (id, text) => {
    const el = modal.querySelector(`#${id}`);
    if (el) el.textContent = text;
  };
  liveInfo.activeTool = describeTool();
  set('doqStylusLivePtr', liveInfo.pointerType);
  set('doqStylusLiveEvent', liveInfo.lastEvent);
  set('doqStylusLivePressure', liveInfo.pressure);
  set('doqStylusLiveTool', liveInfo.activeTool);
}

function recordPointerMeta(e, classification = '') {
  if (e.pointerType) liveInfo.pointerType = e.pointerType;
  if (typeof e.pressure === 'number') liveInfo.pressure = e.pressure.toFixed(2);
  if (classification) {
    const btn = (typeof e.button === 'number') ? `btn ${e.button}` : (e.key ? `key "${e.key}"` : '');
    const mask = (typeof e.buttons === 'number') ? `buttons=${e.buttons}` : '';
    liveInfo.lastEvent = `${btn} ${mask} (${classification})`.trim();
  }
  updateLiveReadoutDOM();
}

function toast(msg, ms = 750) {
  window.__doqNavApi?.showToast?.(msg, ms);
}

function executeAction(actionKey, isRelease = false) {
  const snap = getToolSnapshot();
  if (snap.tool !== 'select') lastNonSelectSnap = snap;

  switch (actionKey) {
    case 'none':
      break;
    case 'toggle_pen_eraser':
      // Strict Pen <-> Eraser: Eraser -> Pen; ANY other tool (incl. Selection) -> Eraser!
      if (snap.kind === 'ink' && snap.tool === 'eraser') {
        window.__doqInkApi?.setTool?.('pen', false);
        toast('Pen', 650);
      } else {
        window.__doqInkApi?.setTool?.('eraser', false);
        toast('Eraser', 650);
      }
      break;
    case 'toggle_selection_prev':
      if (snap.kind === 'cursor' && snap.tool === 'select') {
        applyToolSnapshot(lastNonSelectSnap);
        toast(describeTool(lastNonSelectSnap), 650);
      } else {
        lastNonSelectSnap = snap;
        window.__doqNavApi?.switchCursorToolAndExitInk?.(0, 'Selection (Stylus Btn 2)');
      }
      break;
    case 'temp_eraser_hold':
      if (!isRelease) window.__doqInkApi?.setTool?.('eraser', false);
      break;
    case 'temp_selection_hold':
      if (!isRelease) window.__doqNavApi?.switchCursorToolAndExitInk?.(0, null);
      break;
    case 'hand_hold':
      if (!isRelease) window.__doqNavApi?.switchCursorToolAndExitInk?.(1, null);
      break;
    case 'hand_toggle':
      if (snap.kind === 'cursor' && snap.tool === 'hand') applyToolSnapshot(lastNonSelectSnap);
      else window.__doqNavApi?.switchCursorToolAndExitInk?.(1, 'Hand');
      break;
    case 'undo':
      window.__doqInkApi?.undo?.();
      break;
    case 'redo':
      window.__doqInkApi?.redo?.();
      break;
    case 'tool_pen':
      window.__doqInkApi?.setTool?.('pen', false);
      break;
    case 'tool_eraser':
      window.__doqInkApi?.setTool?.('eraser', false);
      break;
    case 'tool_highlighter':
      window.__doqInkApi?.setTool?.('highlighter', false);
      break;
    case 'tool_draw_shape':
      window.__doqInkApi?.setTool?.('pen', false);
      toast('Hold Shift while drawing for straight line', 1200);
      break;
    case 'prev_page':
      try { window.PDFViewerApplication?.pdfViewer?.previousPage?.(); } catch (_) { /* ignore */ }
      break;
    case 'next_page':
      try { window.PDFViewerApplication?.pdfViewer?.nextPage?.(); } catch (_) { /* ignore */ }
      break;
    default:
      break;
  }
  updateLiveReadoutDOM();
}

const btnStates = {
  btn1: { down: false, isSecondTap: false, holdEngaged: false, chordActive: false, downX: 0, downY: 0, holdPrevSnap: null, engagedHoldAction: 'none', holdTimer: 0, tapTimer: 0 },
  btn2: { down: false, isSecondTap: false, holdEngaged: false, chordActive: false, downX: 0, downY: 0, holdPrevSnap: null, engagedHoldAction: 'none', holdTimer: 0, tapTimer: 0 },
  btn3: { down: false, isSecondTap: false, holdEngaged: false, chordActive: false, downX: 0, downY: 0, holdPrevSnap: null, engagedHoldAction: 'none', holdTimer: 0, tapTimer: 0 },
};

function clearBtnTimers(st) {
  if (st.holdTimer) { clearTimeout(st.holdTimer); st.holdTimer = 0; }
  if (st.tapTimer) { clearTimeout(st.tapTimer); st.tapTimer = 0; }
}

function getBinding(key) {
  return getActiveProfile().bindings[key] || 'none';
}

function engageHold(btnName, fromDrag) {
  const st = btnStates[btnName];
  if (!st || !st.down || st.holdEngaged || st.isSecondTap || st.chordActive) return;
  if (st.holdTimer) { clearTimeout(st.holdTimer); st.holdTimer = 0; }
  st.holdEngaged = true;
  const action = getBinding(`${btnName}Hold`);
  st.engagedHoldAction = action;
  liveInfo.lastEvent = `${btnName.toUpperCase()} (${fromDrag ? 'hold-drag' : 'hold'}) -> ${action}`;
  updateLiveReadoutDOM();
  executeAction(action, false);
}

function restoreFromHold(st) {
  const act = st.engagedHoldAction;
  st.engagedHoldAction = 'none';
  st.holdEngaged = false;
  if ((act === 'temp_eraser_hold' || act === 'temp_selection_hold' || act === 'hand_hold') && st.holdPrevSnap) {
    applyToolSnapshot(st.holdPrevSnap);
  }
  st.holdPrevSnap = null;
  updateLiveReadoutDOM();
}

function onButtonDown(btnName, ev, spaceHeld) {
  if (captureActive) {
    captureActive = false;
    const capBtn = document.getElementById('doqStylusCaptureBtn');
    const capOut = document.getElementById('doqStylusCaptureResult');
    if (capBtn) capBtn.classList.remove('active');
    const info = `Captured: pointerType=${ev.pointerType || 'keyboard'}, button=${ev.button ?? 'n/a'}, buttons=${ev.buttons ?? 'n/a'}, key=${ev.key || 'n/a'}, pressure=${typeof ev.pressure === 'number' ? ev.pressure.toFixed(2) : 'n/a'}`;
    if (capOut) capOut.textContent = info;
    recordPointerMeta(ev, 'captured');
    return { captured: true, startDragZoom: false };
  }

  const st = btnStates[btnName];
  if (!st || st.down) return { captured: false, startDragZoom: false };

  st.down = true;
  st.downX = Number(ev.clientX) || 0;
  st.downY = Number(ev.clientY) || 0;
  st.holdEngaged = false;
  st.chordActive = false;

  // Chord priority: Space + Button 1/2 overrides tap/double-tap/hold
  if (spaceHeld && (btnName === 'btn1' || btnName === 'btn2')) {
    clearBtnTimers(st);
    st.chordActive = true;
    window.__doqNavApi?.setSpacePanned?.(true);
    const chordAct = getBinding(btnName === 'btn1' ? 'spaceBtn1' : 'spaceBtn2');
    recordPointerMeta(ev, `chord:${chordAct}`);
    if (chordAct === 'drag_zoom') {
      return { captured: false, startDragZoom: true };
    }
    executeAction(chordAct, false);
    return { captured: false, startDragZoom: false };
  }

  // Pressing again while single-tap timer pending cancels it & fires double-tap cleanly!
  if (st.tapTimer) {
    clearTimeout(st.tapTimer);
    st.tapTimer = 0;
    st.isSecondTap = true;
    recordPointerMeta(ev, 'double-tap');
    return { captured: false, startDragZoom: false };
  }

  st.isSecondTap = false;
  st.holdPrevSnap = getToolSnapshot(); // snapshot ONCE on initial down
  recordPointerMeta(ev, 'down');

  st.holdTimer = setTimeout(() => engageHold(btnName, false), config.holdMs);
  return { captured: false, startDragZoom: false };
}

function onButtonMotion(btnName, ev) {
  const st = btnStates[btnName];
  if (!st || !st.down || st.isSecondTap || st.chordActive || st.holdEngaged) return;
  const dist = Math.hypot((Number(ev.clientX) || 0) - st.downX, (Number(ev.clientY) || 0) - st.downY);
  if (dist >= config.dragPx) {
    engageHold(btnName, true);
  }
}

function onButtonUp(btnName) {
  const st = btnStates[btnName];
  if (!st || !st.down) return;
  st.down = false;
  if (st.holdTimer) { clearTimeout(st.holdTimer); st.holdTimer = 0; }

  if (st.chordActive) {
    st.chordActive = false;
    return;
  }

  if (st.holdEngaged) {
    restoreFromHold(st);
    return;
  }

  if (st.isSecondTap) {
    st.isSecondTap = false;
    if (btnName !== 'btn3') {
      executeAction(getBinding(`${btnName}DoubleTap`), false);
    }
    return;
  }

  st.tapTimer = setTimeout(() => {
    st.tapTimer = 0;
    const act = getBinding(`${btnName}Tap`);
    liveInfo.lastEvent = `${btnName.toUpperCase()} (tap) -> ${act}`;
    updateLiveReadoutDOM();
    executeAction(act, false);
  }, config.doubleTapMs);
}

function cancelAllHolds() {
  for (const key of Object.keys(btnStates)) {
    const st = btnStates[key];
    if (st.holdTimer) { clearTimeout(st.holdTimer); st.holdTimer = 0; }
    if (st.holdEngaged) restoreFromHold(st);
    st.down = false;
    st.chordActive = false;
  }
}

/* ==========================================================================
   Complete Capture-Phase Context-Menu Suppression on PDF Viewport
   ========================================================================== */
function isInsidePdfViewport(target) {
  const vc = document.getElementById('viewerContainer');
  if (!vc || !target || !vc.contains(target)) return false;
  if (typeof target.closest === 'function') {
    if (target.closest('input, textarea, select, button, #toolbarContainer, #secondaryToolbar, #doqPenPopover, #doqStylusModal, #doqThemePopover')) {
      return false;
    }
  }
  return true;
}

let modalListenersAttached = false;

function onModalPointerDownReadout(e) {
  if (e.pointerType) liveInfo.pointerType = e.pointerType;
  if (typeof e.pressure === 'number') liveInfo.pressure = e.pressure.toFixed(2);
  recordPointerMeta(e, 'down');
}

function onModalPointerMoveReadout(e) {
  if (e.pointerType) liveInfo.pointerType = e.pointerType;
  if (typeof e.pressure === 'number') liveInfo.pressure = e.pressure.toFixed(2);
  updateLiveReadoutDOM();
}

function onModalToolChanged() {
  updateLiveReadoutDOM();
}

function attachModalReadoutListeners() {
  if (modalListenersAttached) return;
  modalListenersAttached = true;
  window.addEventListener('pointerdown', onModalPointerDownReadout, { passive: true });
  window.addEventListener('pointermove', onModalPointerMoveReadout, { passive: true });
  document.addEventListener('doq:tool-changed', onModalToolChanged);
}

function detachModalReadoutListeners() {
  if (!modalListenersAttached) return;
  modalListenersAttached = false;
  window.removeEventListener('pointerdown', onModalPointerDownReadout);
  window.removeEventListener('pointermove', onModalPointerMoveReadout);
  document.removeEventListener('doq:tool-changed', onModalToolChanged);
}

function closeStylusModal(modal) {
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  captureActive = false;
  detachModalReadoutListeners();
}

function installContextMenuBlocking() {
  const vc = document.getElementById('viewerContainer');
  if (vc) {
    vc.setAttribute('data-vscode-context', '{"preventDefaultContextMenuItems": true}');
  }

  const blockCtx = (e) => {
    if (!isInsidePdfViewport(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  const blockAux = (e) => {
    if ((e.button === 1 || e.button === 2) && isInsidePdfViewport(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  };

  document.addEventListener('contextmenu', blockCtx, { capture: true });
  document.addEventListener('auxclick', blockAux, { capture: true });
  if (vc) {
    vc.addEventListener('contextmenu', blockCtx, { capture: true });
    vc.addEventListener('auxclick', blockAux, { capture: true });
  }
}

/* ==========================================================================
   Secondary Toolbar Menu Item & Settings Modal UI (#doqStylusMenuItem)
   ========================================================================== */
function renderProfileControls(modal) {
  const sel = modal.querySelector('#doqStylusProfileSelect');
  if (!sel) return;
  sel.innerHTML = '';
  for (const p of config.profiles) {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = p.name;
    if (p.name === config.activeProfile) opt.selected = true;
    sel.appendChild(opt);
  }
  const prof = getActiveProfile();
  for (const t of TRIGGERS) {
    const combo = modal.querySelector(`[data-trigger="${t.key}"]`);
    if (combo) combo.value = prof.bindings[t.key] || 'none';
  }
  const h = modal.querySelector('#doqStylusHoldMs');
  const d = modal.querySelector('#doqStylusDoubleTapMs');
  const p = modal.querySelector('#doqStylusDragPx');
  if (h) h.value = String(config.holdMs);
  if (d) d.value = String(config.doubleTapMs);
  if (p) p.value = String(config.dragPx);
}

function mountStylusModal() {
  if (document.getElementById('doqStylusModal')) return;
  const modal = document.createElement('div');
  modal.id = 'doqStylusModal';
  modal.hidden = true;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-label', 'Stylus & Hotkeys Settings');

  const triggerRows = TRIGGERS.map((t) => {
    const opts = ACTIONS.map((a) => `<option value="${a.key}">${a.label}</option>`).join('');
    return `<div class="doq-st-row"><label>${t.label}</label><select data-trigger="${t.key}">${opts}</select></div>`;
  }).join('');

  modal.innerHTML = `
    <div class="doq-st-header">
      <span>Stylus &amp; Hotkeys</span>
      <button type="button" id="doqStylusCloseBtn" title="Close">×</button>
    </div>
    <div class="doq-st-section">
      <div class="doq-st-note" title="Browser/Electron webviews do not expose the tablet USB product name for privacy; use Capture Button to verify emitted button numbers.">
        Live Readout <span class="doq-st-info" title="Note: Electron/VS Code webviews do not expose the tablet's USB product name; use Capture Button below to verify exact button numbers.">ⓘ</span>
      </div>
      <div class="doq-st-readout">
        <div><span>Pointer Type:</span> <strong id="doqStylusLivePtr">—</strong></div>
        <div><span>Last Event:</span> <strong id="doqStylusLiveEvent">—</strong></div>
        <div><span>Pressure:</span> <strong id="doqStylusLivePressure">0.00</strong></div>
        <div><span>Active Tool:</span> <strong id="doqStylusLiveTool">—</strong></div>
      </div>
      <div class="doq-st-capture-row">
        <button type="button" id="doqStylusCaptureBtn">Capture Button</button>
        <span id="doqStylusCaptureResult">Click &amp; press any stylus barrel button</span>
      </div>
    </div>
    <div class="doq-st-section">
      <div class="doq-st-note">Profile / Mode (stored independently in PDF Reader)</div>
      <div class="doq-st-prof-row">
        <select id="doqStylusProfileSelect"></select>
        <button type="button" id="doqStylusNewProf">New</button>
        <button type="button" id="doqStylusDupProf">Dup</button>
        <button type="button" id="doqStylusDelProf">Del</button>
        <button type="button" id="doqStylusResetProf">Reset</button>
      </div>
      <div class="doq-st-timings">
        <label>Hold (ms) <input id="doqStylusHoldMs" type="number" min="50" max="1000" step="10" /></label>
        <label>Double-Tap (ms) <input id="doqStylusDoubleTapMs" type="number" min="80" max="600" step="10" /></label>
        <label>Drag (px) <input id="doqStylusDragPx" type="number" min="1" max="24" step="1" /></label>
      </div>
    </div>
    <div class="doq-st-section doq-st-bindings">${triggerRows}</div>
  `;

  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => e.stopPropagation());
  modal.querySelector('#doqStylusCloseBtn').addEventListener('click', () => {
    closeStylusModal(modal);
  });

  modal.querySelector('#doqStylusCaptureBtn').addEventListener('click', (e) => {
    captureActive = !captureActive;
    e.currentTarget.classList.toggle('active', captureActive);
    const out = modal.querySelector('#doqStylusCaptureResult');
    if (out) out.textContent = captureActive ? 'Waiting — press any stylus or mouse button…' : 'Cancelled';
  });

  modal.addEventListener('pointerdown', (e) => {
    if (!captureActive || e.target.closest('#doqStylusCaptureBtn')) return;
    e.preventDefault();
    e.stopPropagation();
    captureActive = false;
    modal.querySelector('#doqStylusCaptureBtn').classList.remove('active');
    const out = modal.querySelector('#doqStylusCaptureResult');
    if (out) {
      out.textContent = `Captured: pointerType=${e.pointerType}, button=${e.button}, buttons=${e.buttons}, pressure=${e.pressure.toFixed(2)}`;
    }
    recordPointerMeta(e, 'captured');
  }, { capture: true });

  modal.querySelector('#doqStylusProfileSelect').addEventListener('change', (e) => {
    config.activeProfile = e.target.value;
    saveConfig();
    renderProfileControls(modal);
  });

  modal.querySelector('#doqStylusNewProf').addEventListener('click', () => {
    const name = (window.prompt('New profile name:', 'Custom') || '').trim();
    if (!name || config.profiles.some((p) => p.name === name)) return;
    config.profiles.push(makeDefaultProfile(name));
    config.activeProfile = name;
    saveConfig();
    renderProfileControls(modal);
  });

  modal.querySelector('#doqStylusDupProf').addEventListener('click', () => {
    const cur = getActiveProfile();
    const name = (window.prompt('Duplicate profile name:', `${cur.name} Copy`) || '').trim();
    if (!name || config.profiles.some((p) => p.name === name)) return;
    config.profiles.push({ name, bindings: { ...cur.bindings } });
    config.activeProfile = name;
    saveConfig();
    renderProfileControls(modal);
  });

  modal.querySelector('#doqStylusDelProf').addEventListener('click', () => {
    if (config.profiles.length <= 1 || config.activeProfile === 'Default') return;
    config.profiles = config.profiles.filter((p) => p.name !== config.activeProfile);
    config.activeProfile = config.profiles[0].name;
    saveConfig();
    renderProfileControls(modal);
  });

  modal.querySelector('#doqStylusResetProf').addEventListener('click', () => {
    const prof = getActiveProfile();
    prof.bindings = makeDefaultProfile(prof.name).bindings;
    saveConfig();
    renderProfileControls(modal);
  });

  for (const id of ['doqStylusHoldMs', 'doqStylusDoubleTapMs', 'doqStylusDragPx']) {
    modal.querySelector(`#${id}`).addEventListener('change', () => {
      config.holdMs = Math.max(50, Math.min(1000, Number(modal.querySelector('#doqStylusHoldMs').value) || 200));
      config.doubleTapMs = Math.max(80, Math.min(600, Number(modal.querySelector('#doqStylusDoubleTapMs').value) || 240));
      config.dragPx = Math.max(1, Math.min(24, Number(modal.querySelector('#doqStylusDragPx').value) || 4));
      saveConfig();
    });
  }

  modal.querySelectorAll('[data-trigger]').forEach((sel) => {
    sel.addEventListener('change', () => {
      getActiveProfile().bindings[sel.dataset.trigger] = sel.value;
      saveConfig();
    });
  });

  document.addEventListener('click', (e) => {
    if (!modal.hidden && !e.target.closest?.('#doqStylusMenuItem') && !modal.contains(e.target)) {
      closeStylusModal(modal);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) {
      closeStylusModal(modal);
    }
  });

  renderProfileControls(modal);
}

function mountStylusToolsMenuItem() {
  const oldBtn = document.getElementById('doqStylusButton');
  if (oldBtn) oldBtn.remove();
  if (document.getElementById('doqStylusMenuItem')) return;

  const container = document.getElementById('secondaryToolbarButtonContainer');
  if (!container) return;

  const docProps = document.getElementById('documentProperties');

  const btn = document.createElement('button');
  btn.id = 'doqStylusMenuItem';
  btn.className = 'toolbarButton labeled';
  btn.type = 'button';
  btn.tabIndex = 0;
  btn.title = 'Stylus & Hotkeys — live readout, profiles & button capture';
  btn.setAttribute('aria-label', 'Stylus Settings');
  btn.innerHTML =
    '<svg class="doq-menu-icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M13.5 3.5l3 3-9.5 9.5L3 17l1-4z"/>' +
    '<circle cx="12.5" cy="7.5" r="0.9" fill="currentColor"/>' +
    '<circle cx="10.2" cy="9.8" r="0.9" fill="currentColor"/>' +
    '</svg>' +
    '<span>Stylus Settings…</span>';

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    try {
      window.PDFViewerApplication?.secondaryToolbar?.close?.();
    } catch (_) { /* ignore */ }
    mountStylusModal();
    const modal = document.getElementById('doqStylusModal');
    if (!modal) return;
    if (!modal.hidden) {
      closeStylusModal(modal);
    } else {
      modal.hidden = false;
      renderProfileControls(modal);
      updateLiveReadoutDOM();
      attachModalReadoutListeners();
    }
  });

  if (docProps && docProps.parentNode === container) {
    container.insertBefore(btn, docProps);
  } else {
    container.appendChild(btn);
  }
}

window.__doqStylus = {
  onButtonDown,
  onButtonMotion,
  onButtonUp,
  cancelAllHolds,
  recordPointerMeta,
  getConfig: () => config,
  isCaptureActive: () => captureActive,
};

function initStylusModule() {
  installContextMenuBlocking();
  mountStylusToolsMenuItem();
  mountStylusModal();
  setTimeout(mountStylusToolsMenuItem, 300);
  setTimeout(installContextMenuBlocking, 300);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStylusModule, { once: true });
} else {
  initStylusModule();
}
