/* ==========================================================================
   ink-server.js — Loopback-Only WebSocket Ink Bridge, Unsaved Close Prompt,
   Deleted-PDF Sync, Dropped-PDF Opener & Vector PDF Exporter
   - Binds strictly to 127.0.0.1:41937 (allowed natively by PDF.js viewer CSP)
   - Explicit save: strokes live in RAM draft cache while dirty; Ctrl+S / Save
     flushes <doc>.ink.json + <doc>_annotated.pdf and clears dirty state
   - Closing a tab with unsaved annotations fires onUnsavedClose(pdfPath, draft)
     after a 450 ms grace period (avoids false prompt on Ctrl+S LaTeX reloads!)
   - If the user deleted <doc>_annotated.pdf on disk, load_ink automatically
     cleans up the orphaned <doc>.ink.json so old annotations never reappear!
   - Handles open_pdf messages from drag-and-drop onto an open PDF viewer
   ========================================================================== */

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fileURLToPath } = require('url');
const { readXoppToStrokes, buildXoppBuffer, getXoppPath } = require('./xopp-codec');

const INK_WS_PORT = 41937;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

let pdfLibCache = null;
function getPdfLib() {
  if (!pdfLibCache) {
    pdfLibCache = require('pdf-lib');
  }
  return pdfLibCache;
}

function pdfUriToLocalPath(pdfUri) {
  if (!pdfUri || typeof pdfUri !== 'string') return null;
  let fsPath = pdfUri;
  if (fsPath.startsWith('file://')) {
    try {
      fsPath = fileURLToPath(fsPath);
    } catch (_) {
      return null;
    }
  } else {
    try {
      fsPath = decodeURIComponent(fsPath);
    } catch (_) { /* ignore */ }
  }
  if (!fsPath.toLowerCase().endsWith('.pdf')) return null;
  return path.resolve(fsPath);
}

function hexToRgb01(hex) {
  const clean = (hex || '#E03131').replace('#', '');
  if (clean.length !== 6) return [0.88, 0.19, 0.19];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function pointsToScaledSvgPath(pts, pageW, pageH) {
  if (!pts || pts.length === 0) return '';
  const sx = (nx) => ((nx / 1000) * pageW).toFixed(2);
  const sy = (ny) => ((ny / 1000) * pageH).toFixed(2);
  if (pts.length === 1) {
    const x = Number(sx(pts[0][0]));
    const y = Number(sy(pts[0][1]));
    return `M ${x} ${y} L ${(x + 0.2).toFixed(2)} ${(y + 0.2).toFixed(2)}`;
  }
  let d = `M ${sx(pts[0][0])} ${sy(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const midY = (pts[i][1] + pts[i + 1][1]) * 0.5;
    d += ` Q ${sx(pts[i][0])} ${sy(pts[i][1])} ${sx(midX)} ${sy(midY)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${sx(last[0])} ${sy(last[1])}`;
  return d;
}

function getAnnotatedPdfPath(pdfPath) {
  return pdfPath.replace(/\.pdf$/i, '_annotated.pdf');
}

function getInkJsonPath(pdfPath) {
  return pdfPath.replace(/\.pdf$/i, '.ink.json');
}

const pageDimsCache = new Map();
const lastSelfWriteByXopp = new Map();

function normKey(p) {
  return process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
}

async function atomicWriteFile(dstPath, data) {
  const tmpPath = `${dstPath}.vsink.tmp`;
  await fs.promises.writeFile(tmpPath, data);
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await fs.promises.rename(tmpPath, dstPath);
      return;
    } catch (err) {
      if (attempt === 5) {
        try { await fs.promises.unlink(tmpPath); } catch (_) { /* ignore */ }
        throw err;
      }
      await new Promise((r) => setTimeout(r, 35 * (attempt + 1)));
    }
  }
}

async function getPdfPageDims(pdfPath) {
  const key = normKey(pdfPath);
  const st = await fs.promises.stat(pdfPath);
  const cached = pageDimsCache.get(key);
  if (cached && cached.mtimeMs === st.mtimeMs) {
    return cached.dims;
  }
  const { PDFDocument } = getPdfLib();
  const rawBytes = await fs.promises.readFile(pdfPath);
  const pdfDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
  const dims = pdfDoc.getPages().map((p) => {
    const s = p.getSize();
    return { width: s.width, height: s.height };
  });
  pageDimsCache.set(key, { mtimeMs: st.mtimeMs, dims });
  return dims;
}

async function exportAnnotatedPdf(pdfPath, strokesByPage) {
  const { PDFDocument, rgb, LineCapStyle } = getPdfLib();
  const rawBytes = await fs.promises.readFile(pdfPath);
  const pdfDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  for (const [pageStr, strokeList] of Object.entries(strokesByPage || {})) {
    const pageIdx = Number(pageStr) - 1;
    if (!Number.isInteger(pageIdx) || pageIdx < 0 || pageIdx >= pages.length) continue;
    if (!Array.isArray(strokeList) || strokeList.length === 0) continue;

    const page = pages[pageIdx];
    const { width: pageW, height: pageH } = page.getSize();

    for (const stroke of strokeList) {
      if (!stroke?.points || stroke.points.length === 0) continue;
      const svgPath = pointsToScaledSvgPath(stroke.points, pageW, pageH);
      if (!svgPath) continue;
      const exportHex = stroke.adaptiveInk ? '#1A1D23' : stroke.color;
      const [r, g, b] = hexToRgb01(exportHex);
      const strokePt = Math.max(0.5, ((Number(stroke.width) || 2.2) / 1000) * pageW);
      const opacity = stroke.tool === 'highlighter'
        ? Math.max(0.05, Math.min(1, Number(stroke.opacity) || 0.36))
        : 1.0;
      page.drawSvgPath(svgPath, {
        x: 0,
        y: pageH,
        borderColor: rgb(r, g, b),
        borderWidth: strokePt,
        borderOpacity: opacity,
        borderLineCap: LineCapStyle.Round,
      });
    }
  }

  const outPath = getAnnotatedPdfPath(pdfPath);
  const outBytes = await pdfDoc.save();
  await atomicWriteFile(outPath, outBytes);
  return outPath;
}

async function saveInkFiles(pdfPath, strokesByPage, exportPdf = true) {
  const xoppPath = getXoppPath(pdfPath);
  const inkJsonPath = getInkJsonPath(pdfPath);
  const annPdfPath = getAnnotatedPdfPath(pdfPath);
  const annotatedPages = Object.keys(strokesByPage || {})
    .filter((k) => Array.isArray(strokesByPage[k]) && strokesByPage[k].length > 0)
    .map(Number)
    .sort((a, b) => a - b);

  if (annotatedPages.length === 0) {
    lastSelfWriteByXopp.set(normKey(xoppPath), Date.now());
    if (fs.existsSync(xoppPath)) await fs.promises.unlink(xoppPath);
    if (fs.existsSync(inkJsonPath)) await fs.promises.unlink(inkJsonPath);
    if (fs.existsSync(annPdfPath)) await fs.promises.unlink(annPdfPath);
    return { annotatedPages: [], exportedFile: 'Annotations cleared' };
  }

  // Write shared standard Zournal++ .xopp file atomically (< 2 ms)
  const dims = await getPdfPageDims(pdfPath);
  const xoppBuf = buildXoppBuffer(pdfPath, dims, strokesByPage);
  lastSelfWriteByXopp.set(normKey(xoppPath), Date.now());
  await atomicWriteFile(xoppPath, xoppBuf);
  lastSelfWriteByXopp.set(normKey(xoppPath), Date.now());

  // Clean up legacy .ink.json once migrated to shared .xopp
  if (fs.existsSync(inkJsonPath)) {
    try { await fs.promises.unlink(inkJsonPath); } catch (_) { /* ignore */ }
  }

  let exportedFile = null;
  if (exportPdf) {
    const outPath = await exportAnnotatedPdf(pdfPath, strokesByPage);
    exportedFile = path.basename(outPath);
  }
  return { annotatedPages, exportedFile };
}

function normalizeCandidatePath(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let p = raw.trim();
  if (!p) return null;
  // Handle vscode-file://vscode-app/... or file://... URIs
  if (/^vscode-file:\/\//i.test(p)) {
    p = p.replace(/^vscode-file:\/\/[^/]*/i, 'file://');
  }
  if (/^file:\/\//i.test(p)) {
    try {
      p = fileURLToPath(p);
    } catch (_) {
      return null;
    }
  } else {
    try {
      p = decodeURIComponent(p);
    } catch (_) { /* ignore */ }
  }
  // Strip query/hash fragments
  p = p.replace(/[?#].*$/, '');
  if (!/\.pdf$/i.test(p)) return null;
  return path.resolve(p);
}

const SKIP_SEARCH_DIRS = new Set([
  'node_modules', '.git', '.vscode', '.antigravity-ide', 'AppData',
  '$Recycle.Bin', 'System Volume Information', 'Windows', 'Program Files',
]);

function boundedFindPdfOnDisk(roots, targetNamesLower, sizeHints) {
  const visited = new Set();
  const queue = [];
  for (const r of roots) {
    if (!r) continue;
    const norm = path.resolve(r);
    if (!visited.has(norm.toLowerCase()) && fs.existsSync(norm)) {
      visited.add(norm.toLowerCase());
      queue.push({ dir: norm, depth: 0 });
    }
  }

  let fallbackMatch = null;
  let dirsScanned = 0;
  const MAX_DIRS = 200;
  const MAX_DEPTH = 4;

  while (queue.length > 0 && dirsScanned < MAX_DIRS) {
    const { dir, depth } = queue.shift();
    dirsScanned++;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const ent of entries) {
      if (ent.isFile()) {
        const lower = ent.name.toLowerCase();
        if (targetNamesLower.has(lower)) {
          const full = path.join(dir, ent.name);
          const wantedSize = sizeHints.get(lower);
          if (wantedSize !== undefined) {
            try {
              if (fs.statSync(full).size === wantedSize) return full;
            } catch (_) { /* ignore */ }
          }
          if (!fallbackMatch) fallbackMatch = full;
        }
      } else if (ent.isDirectory() && depth < MAX_DEPTH && !SKIP_SEARCH_DIRS.has(ent.name) && !ent.name.startsWith('.')) {
        const sub = path.join(dir, ent.name);
        const key = sub.toLowerCase();
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ dir: sub, depth: depth + 1 });
        }
      }
    }
  }
  return fallbackMatch;
}

async function resolveDroppedPdfPath(targets, names, fileMeta, currentPdfPath, workspaceDirs = [], findWorkspacePdf = null) {
  // Tier 1: Direct URI / filesystem path
  for (const t of (targets || [])) {
    const p = normalizeCandidatePath(t);
    if (p && fs.existsSync(p)) return p;
  }

  const cleanNames = [];
  const sizeHints = new Map();
  for (const m of (fileMeta || [])) {
    if (m && typeof m.name === 'string' && /\.pdf$/i.test(m.name)) {
      const base = path.basename(m.name);
      cleanNames.push(base);
      if (typeof m.size === 'number') sizeHints.set(base.toLowerCase(), m.size);
    }
  }
  for (const n of (names || [])) {
    if (typeof n === 'string' && /\.pdf$/i.test(n)) {
      const base = path.basename(n);
      if (!cleanNames.includes(base)) cleanNames.push(base);
    }
  }
  if (cleanNames.length === 0) return null;

  // Tier 2: Fast VS Code workspace index search
  if (typeof findWorkspacePdf === 'function') {
    for (const base of cleanNames) {
      try {
        const found = await findWorkspacePdf(base, sizeHints.get(base.toLowerCase()));
        if (found && fs.existsSync(found)) return found;
      } catch (_) { /* ignore */ }
    }
  }

  // Tier 3: Fast bounded BFS across current dir, parent dir, workspace + sibling dirs, Desktop/Downloads/Documents
  const searchRoots = [];
  if (currentPdfPath) {
    const curDir = path.dirname(currentPdfPath);
    searchRoots.push(curDir);
    searchRoots.push(path.dirname(curDir));
  }
  for (const d of (workspaceDirs || [])) {
    if (!d) continue;
    searchRoots.push(d);
    searchRoots.push(path.dirname(d));
  }
  const home = os.homedir();
  searchRoots.push(path.join(home, 'Desktop'));
  searchRoots.push(path.join(home, 'Downloads'));
  searchRoots.push(path.join(home, 'Documents'));

  const targetNamesLower = new Set(cleanNames.map((n) => n.toLowerCase()));
  return boundedFindPdfOnDisk(searchRoots, targetNamesLower, sizeHints);
}

/* ==========================================================================
   Minimal RFC 6455 WebSocket Frame Codec (Zero External Dependencies)
   ========================================================================== */
function encodeWsTextFrame(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeWsPongFrame(payload) {
  const len = Math.min(125, payload.length);
  const header = Buffer.alloc(2);
  header[0] = 0x8a;
  header[1] = len;
  return Buffer.concat([header, payload.subarray(0, len)]);
}

function startInkServer(port = INK_WS_PORT, hooks = {}) {
  /** @type {Map<string, { strokesByPage: object, dirty: boolean }>} */
  const ramDrafts = new Map();
  /** @type {Map<string, Set<object>>} */
  const socketsByPdf = new Map();
  /** @type {Map<string, NodeJS.Timeout>} */
  const closeTimers = new Map();
  /** @type {Map<string, { watcher: fs.FSWatcher, timer: NodeJS.Timeout|null, xoppNameLower: string }>} */
  const xoppWatchersByPdf = new Map();

  function ensureXoppWatcher(pdfPath) {
    if (xoppWatchersByPdf.has(pdfPath)) return;
    const dir = path.dirname(pdfPath);
    const xoppPath = getXoppPath(pdfPath);
    const xoppNameLower = path.basename(xoppPath).toLowerCase();
    try {
      const entry = { watcher: null, timer: null, xoppNameLower };
      entry.watcher = fs.watch(dir, (_eventType, filename) => {
        if (!filename || String(filename).toLowerCase() !== xoppNameLower) return;
        const selfStamp = lastSelfWriteByXopp.get(normKey(xoppPath)) || 0;
        if (Date.now() - selfStamp < 750) return;
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          entry.timer = null;
          const stampNow = lastSelfWriteByXopp.get(normKey(xoppPath)) || 0;
          if (Date.now() - stampNow < 750) return;
          const socks = socketsByPdf.get(pdfPath);
          if (!socks || socks.size === 0) return;
          try {
            const parsed = fs.existsSync(xoppPath) ? readXoppToStrokes(xoppPath) : { strokesByPage: {} };
            ramDrafts.delete(pdfPath);
            const frame = encodeWsTextFrame(JSON.stringify({
              type: 'external_ink_updated',
              strokesByPage: parsed.strokesByPage || {},
            }));
            for (const s of socks) {
              if (!s.destroyed) {
                try { s.write(frame); } catch (_) { /* ignore */ }
              }
            }
          } catch (_) { /* ignore transient partial read */ }
        }, 250);
      });
      entry.watcher.on('error', () => { /* ignore */ });
      xoppWatchersByPdf.set(pdfPath, entry);
    } catch (_) { /* ignore */ }
  }

  function releaseXoppWatcher(pdfPath) {
    const entry = xoppWatchersByPdf.get(pdfPath);
    if (!entry) return;
    xoppWatchersByPdf.delete(pdfPath);
    if (entry.timer) clearTimeout(entry.timer);
    try { entry.watcher.close(); } catch (_) { /* ignore */ }
  }

  async function handleMessage(msg, socket, sockMeta) {
    if (msg.type === 'open_pdf') {
      const curPath = pdfUriToLocalPath(msg.currentPdfUri);
      const wsDirs = typeof hooks.getWorkspaceDirs === 'function' ? hooks.getWorkspaceDirs() : [];
      const resolved = await resolveDroppedPdfPath(
        msg.targets,
        msg.names,
        msg.fileMeta,
        curPath,
        wsDirs,
        hooks.findWorkspacePdf
      );
      if (resolved && typeof hooks.onOpenPdf === 'function') {
        await hooks.onOpenPdf(resolved);
        return { type: 'opened_pdf', name: path.basename(resolved) };
      }
      // Tier 4 fallback: ask webview to stream the dropped File's bytes so ANY folder on disk works!
      const fallbackName = (msg.fileMeta && msg.fileMeta[0]?.name) || (msg.names && msg.names[0]);
      if (fallbackName) {
        return { type: 'need_pdf_bytes', name: fallbackName };
      }
      return { type: 'error', message: 'Could not open dropped PDF' };
    }

    if (msg.type === 'open_pdf_bytes') {
      const safeName = path.basename(String(msg.name || 'dropped.pdf')).replace(/[<>:"/\\|?*]/g, '_');
      if (!/\.pdf$/i.test(safeName) || typeof msg.base64 !== 'string') {
        return { type: 'error', message: 'Invalid PDF payload' };
      }
      const bytes = Buffer.from(msg.base64, 'base64');
      if (bytes.length === 0 || bytes.length > 40 * 1024 * 1024) {
        return { type: 'error', message: 'Dropped PDF exceeds 40 MB limit' };
      }
      const tmpDir = path.join(os.tmpdir(), 'paz-dropped-pdfs');
      await fs.promises.mkdir(tmpDir, { recursive: true });
      const outPath = path.join(tmpDir, safeName);
      await fs.promises.writeFile(outPath, bytes);
      if (typeof hooks.onOpenPdf === 'function') {
        await hooks.onOpenPdf(outPath);
        return { type: 'opened_pdf', name: safeName };
      }
      return { type: 'error', message: 'PDF opener unavailable' };
    }

    const pdfPath = pdfUriToLocalPath(msg.pdfUri);
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return { type: 'error', message: 'PDF file not found on disk' };
    }

    // Track socket -> pdfPath association & cancel pending close prompt on reconnect!
    if (sockMeta.pdfPath !== pdfPath) {
      if (sockMeta.pdfPath && socketsByPdf.has(sockMeta.pdfPath)) {
        socketsByPdf.get(sockMeta.pdfPath).delete(socket);
      }
      sockMeta.pdfPath = pdfPath;
      if (!socketsByPdf.has(pdfPath)) socketsByPdf.set(pdfPath, new Set());
      socketsByPdf.get(pdfPath).add(socket);
      ensureXoppWatcher(pdfPath);
    }
    if (closeTimers.has(pdfPath)) {
      clearTimeout(closeTimers.get(pdfPath));
      closeTimers.delete(pdfPath);
    }

    if (msg.type === 'open_in_zournal') {
      // Flush any unsaved RAM strokes first so Zournal++ opens with the latest edits!
      const draft = ramDrafts.get(pdfPath);
      if (draft && draft.dirty) {
        await saveInkFiles(pdfPath, draft.strokesByPage, true);
        ramDrafts.delete(pdfPath);
      }
      if (typeof hooks.onOpenInZournal === 'function') {
        const ok = await hooks.onOpenInZournal(pdfPath, Number(msg.page) || 1);
        if (ok) return { type: 'opened_in_zournal' };
        return { type: 'error', message: 'Zournal++ executable not found — run register-zournalpp.ps1' };
      }
      return { type: 'error', message: 'Zournal++ bridge unavailable' };
    }

    if (msg.type === 'load_ink') {
      const draft = ramDrafts.get(pdfPath);
      if (!msg.forceDisk && draft && draft.dirty) {
        return { type: 'loaded_ink', strokesByPage: draft.strokesByPage, isDirtyDraft: true };
      }

      const xoppPath = getXoppPath(pdfPath);
      const inkJsonPath = getInkJsonPath(pdfPath);
      const annPdfPath = getAnnotatedPdfPath(pdfPath);

      if (fs.existsSync(xoppPath)) {
        try {
          const parsed = readXoppToStrokes(xoppPath);
          ramDrafts.delete(pdfPath);
          return { type: 'loaded_ink', strokesByPage: parsed.strokesByPage || {}, isDirtyDraft: false };
        } catch (_) {
          return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false };
        }
      }

      // Backward-compatible one-time read of legacy .ink.json (if present alongside _annotated.pdf)
      if (fs.existsSync(inkJsonPath)) {
        if (!fs.existsSync(annPdfPath)) {
          try { await fs.promises.unlink(inkJsonPath); } catch (_) { /* ignore */ }
          return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false };
        }
        try {
          const parsed = JSON.parse(await fs.promises.readFile(inkJsonPath, 'utf8'));
          return { type: 'loaded_ink', strokesByPage: parsed.strokesByPage || {}, isDirtyDraft: false };
        } catch (_) {
          return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false };
        }
      }
      return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false };
    }

    if (msg.type === 'sync_draft') {
      ramDrafts.set(pdfPath, {
        strokesByPage: msg.strokesByPage || {},
        dirty: Boolean(msg.dirty),
      });
      return null;
    }

    if (msg.type === 'save_ink') {
      const strokesByPage = msg.strokesByPage || {};
      const res = await saveInkFiles(pdfPath, strokesByPage, msg.exportPdf !== false);
      ramDrafts.delete(pdfPath);
      return {
        type: 'saved_ink',
        annotatedPages: res.annotatedPages,
        exportedFile: msg.notify ? res.exportedFile : null,
      };
    }

    return null;
  }

  const server = http.createServer((_req, res) => {
    res.writeHead(426, { 'Content-Type': 'text/plain' });
    res.end('WebSocket upgrade required');
  });

  const allSockets = new Set();

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    allSockets.add(socket);
    const sockMeta = { pdfPath: null };
    let buffer = Buffer.alloc(0);

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const b0 = buffer[0];
        const b1 = buffer[1];
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (buffer.length < 4) return;
          payloadLen = buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buffer.length < 10) return;
          payloadLen = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }

        const totalLen = offset + (masked ? 4 : 0) + payloadLen;
        if (buffer.length < totalLen) return;

        let maskKey = null;
        if (masked) {
          maskKey = buffer.subarray(offset, offset + 4);
          offset += 4;
        }
        const rawPayload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
        buffer = buffer.subarray(totalLen);

        if (masked && maskKey) {
          for (let i = 0; i < rawPayload.length; i++) {
            rawPayload[i] ^= maskKey[i & 3];
          }
        }

        if (opcode === 0x8) {
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          socket.write(encodeWsPongFrame(rawPayload));
          continue;
        }
        if (opcode === 0x1) {
          let parsed;
          try {
            parsed = JSON.parse(rawPayload.toString('utf8'));
          } catch (_) {
            continue;
          }
          handleMessage(parsed, socket, sockMeta)
            .then((reply) => {
              if (reply && !socket.destroyed) {
                socket.write(encodeWsTextFrame(JSON.stringify(reply)));
              }
            })
            .catch((err) => {
              if (!socket.destroyed) {
                socket.write(encodeWsTextFrame(JSON.stringify({ type: 'error', message: String(err.message || err) })));
              }
            });
        }
      }
    });

    const cleanup = () => {
      allSockets.delete(socket);
      const pdfPath = sockMeta.pdfPath;
      if (!pdfPath) return;
      const set = socketsByPdf.get(pdfPath);
      if (set) {
        set.delete(socket);
        if (set.size === 0) {
          socketsByPdf.delete(pdfPath);
          releaseXoppWatcher(pdfPath);
          const draft = ramDrafts.get(pdfPath);
          if (draft && draft.dirty && typeof hooks.onUnsavedClose === 'function') {
            // 450 ms grace period avoids false prompt on fast Ctrl+S LaTeX viewer reload
            const timer = setTimeout(() => {
              closeTimers.delete(pdfPath);
              if (socketsByPdf.has(pdfPath)) return;
              const latest = ramDrafts.get(pdfPath);
              if (!latest || !latest.dirty) return;
              ramDrafts.delete(pdfPath);
              void hooks.onUnsavedClose(pdfPath, latest.strokesByPage);
            }, 450);
            closeTimers.set(pdfPath, timer);
          }
        }
      }
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') return;
  });

  server.listen(port, '127.0.0.1');

  return {
    server,
    dispose() {
      for (const t of closeTimers.values()) clearTimeout(t);
      closeTimers.clear();
      for (const pdfPath of Array.from(xoppWatchersByPdf.keys())) releaseXoppWatcher(pdfPath);
      for (const s of allSockets) {
        try { s.destroy(); } catch (_) { /* ignore */ }
      }
      allSockets.clear();
      try { server.close(); } catch (_) { /* ignore */ }
    },
  };
}

module.exports = {
  INK_WS_PORT,
  startInkServer,
  exportAnnotatedPdf,
  saveInkFiles,
  pdfUriToLocalPath,
  resolveDroppedPdfPath,
};
