/* ==========================================================================
   ink-server.js — Loopback-Only WebSocket Ink Bridge, Lossless .xopp Sync,
   Trailing-Edge Directory Watcher, Dropped-PDF Opener & Vector PDF Exporter
   - Binds strictly to 127.0.0.1:41937 (allowed natively by PDF.js viewer CSP)
   - Losslessly merges PDF Reader strokes into <layer name="PDF Reader"> of
     shared <doc>.xopp WITHOUT ever altering Zournal++ strokes, text, LaTeX
     images, variable pressure widths, or inserted non-PDF pages!
   - Serializes per-PDF writes & awaits in-flight flushes on webview refresh
   - Trailing-edge parent-directory watcher with content-hash self-write
     suppression & 50 ms retry on EPERM/EBUSY/zero-byte/truncated gzip
   ========================================================================== */

const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fileURLToPath } = require('url');
const {
  computeBufferHash,
  parseXoppBufferToStrokes,
  mergePdfReaderStrokesIntoXopp,
  getXoppPath,
} = require('./xopp-codec');

const INK_WS_PORT = 41937;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
// Largest message accepted from a viewer. A 40 MB dropped PDF is the biggest
// legitimate one: base64 makes it about 54 MB of text.
const MAX_WS_MESSAGE_BYTES = 64 * 1024 * 1024;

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
const writeQueues = new Map();

// Revision name used while <doc>.xopp does not exist.
const NO_FILE_REV = 'DELETED';
// Reader stroke ids in each file revision that was sent to a viewer. A save names
// the revision it is based on, so ink added to the file since then can be told
// apart from ink the viewer erased.
const readerIdsByRev = new Map();
const MAX_REMEMBERED_REVS = 64;

function readerStrokeIds(strokesByPage) {
  return Object.values(strokesByPage || {}).flat().filter((s) => s.origin !== 'zournal').map((s) => s.id);
}

function rememberRev(rev, strokesByPage) {
  readerIdsByRev.delete(rev);
  readerIdsByRev.set(rev, readerStrokeIds(strokesByPage));
  if (readerIdsByRev.size > MAX_REMEMBERED_REVS) {
    readerIdsByRev.delete(readerIdsByRev.keys().next().value);
  }
}

/**
 * Reader stroke ids a viewer knows about: those in the revision it loaded, plus
 * its own saved strokes. A viewer is { baseRev, ownIds }; baseRev is null when
 * loading failed. Returns null when unknown, which means that the viewer's list
 * is taken as complete.
 */
function knownReaderIds(viewer) {
  if (!viewer || viewer.baseRev === undefined) return null;
  const isEmptyBase = viewer.baseRev === null || viewer.baseRev === NO_FILE_REV;
  const base = isEmptyBase ? [] : readerIdsByRev.get(viewer.baseRev);
  return base ? new Set([...base, ...viewer.ownIds]) : null;
}

function normKey(p) {
  return process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
}

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function enqueuePdfWrite(pdfPath, fn) {
  const key = normKey(pdfPath);
  const prev = writeQueues.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeQueues.set(key, next.catch(() => { /* keep queue healthy */ }));
  return next;
}

async function flushPdfQueue(pdfPath) {
  const pending = writeQueues.get(normKey(pdfPath));
  if (pending) {
    try { await pending; } catch (_) { /* ignore */ }
  }
}

async function atomicWriteFile(dstPath, data) {
  const tmpPath = `${dstPath}.vsink.${process.pid}.${Date.now()}.tmp`;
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
      await sleepMs(35 * (attempt + 1));
    }
  }
}

/**
 * Read & parse <doc>.xopp with one 50 ms retry (up to 2 retries) on EPERM/EBUSY,
 * zero-byte read, or truncated gzip.
 */
async function readXoppWithRetry(xoppPath, pdfPageCount = null) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!fs.existsSync(xoppPath)) {
        return { exists: false, rawBuf: null, parsed: { strokesByPage: Object.create(null), pageDims: [], revHash: null, hasNonPdfPages: false, hasZournalContent: false }, mtimeMs: 0 };
      }
      const rawBuf = await fs.promises.readFile(xoppPath);
      if (!rawBuf || rawBuf.length === 0) {
        throw new Error('Zero-byte .xopp read');
      }
      const parsed = parseXoppBufferToStrokes(rawBuf, { pdfPageCount });
      let mtimeMs = 0;
      try { mtimeMs = (await fs.promises.stat(xoppPath)).mtimeMs; } catch (_) { /* ignore */ }
      return { exists: true, rawBuf, parsed, mtimeMs };
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await sleepMs(50);
      }
    }
  }
  throw lastErr || new Error('Failed to read .xopp');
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
      const exportHex = stroke.adaptiveInk ? '#1A1D23' : stroke.color;
      const [r, g, b] = hexToRgb01(exportHex);
      const opacity = stroke.tool === 'highlighter'
        ? Math.max(0.05, Math.min(1, Number(stroke.opacity) || 0.36))
        : 1.0;

      if (stroke.tool !== 'highlighter' && Array.isArray(stroke.widths) && stroke.widths.length >= 2 && stroke.points.length >= 2) {
        const pts = stroke.points;
        for (let i = 0; i < pts.length - 1; i++) {
          const wNorm = stroke.widths[Math.min(i, stroke.widths.length - 1)] || stroke.width || 2.2;
          const strokePt = Math.max(0.45, (Number(wNorm) / 1000) * pageW);
          page.drawLine({
            start: { x: (pts[i][0] / 1000) * pageW, y: pageH - (pts[i][1] / 1000) * pageH },
            end: { x: (pts[i + 1][0] / 1000) * pageW, y: pageH - (pts[i + 1][1] / 1000) * pageH },
            thickness: strokePt,
            color: rgb(r, g, b),
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else {
        const svgPath = pointsToScaledSvgPath(stroke.points, pageW, pageH);
        if (!svgPath) continue;
        const strokePt = Math.max(0.5, ((Number(stroke.width) || 2.2) / 1000) * pageW);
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
  }

  const outPath = getAnnotatedPdfPath(pdfPath);
  const outBytes = await pdfDoc.save();
  await atomicWriteFile(outPath, outBytes);
  return outPath;
}

function extractPdfReaderOnlyStrokes(strokesByPage) {
  const out = Object.create(null);
  for (const [k, list] of Object.entries(strokesByPage || {})) {
    const pNo = Number(k);
    if (!Number.isInteger(pNo) || pNo < 1 || !Array.isArray(list)) continue;
    const owned = list.filter((s) => s && s.origin !== 'zournal' && Array.isArray(s.points) && s.points.length > 0);
    if (owned.length > 0) {
      out[pNo] = owned;
    }
  }
  return out;
}

/** What the file would contain once the draft is saved into it. */
function applyDraft(rawBuf, pdfPath, dims, draft) {
  const merged = mergePdfReaderStrokesIntoXopp(
    rawBuf,
    pdfPath,
    dims,
    extractPdfReaderOnlyStrokes(draft.strokesByPage),
    knownReaderIds(draft.viewer)
  );
  return parseXoppBufferToStrokes(merged.buffer, { pdfPageCount: dims.length }).strokesByPage;
}

async function saveInkFilesUnlocked(pdfPath, clientStrokesByPage, exportPdf, viewer) {
  const xoppPath = getXoppPath(pdfPath);
  const inkJsonPath = getInkJsonPath(pdfPath);
  const annPdfPath = getAnnotatedPdfPath(pdfPath);
  const dims = await getPdfPageDims(pdfPath);

  // ALWAYS re-read latest .xopp from disk right before merging so Zournal++ strokes are never clobbered!
  const current = await readXoppWithRetry(xoppPath, dims.length);
  const pdfReaderOnly = extractPdfReaderOnlyStrokes(clientStrokesByPage);
  const known = knownReaderIds(viewer);
  // The file changed since this viewer last heard of it, so it needs the result.
  const diskRev = current.exists ? current.parsed.revHash : NO_FILE_REV;
  const refresh = known !== null && viewer.baseRev !== diskRev;

  const mergedResult = mergePdfReaderStrokesIntoXopp(
    current.exists ? current.rawBuf : null,
    pdfPath,
    dims,
    pdfReaderOnly,
    known
  );

  if (!mergedResult.hasAnyContent && !current.parsed.hasNonPdfPages && !current.parsed.hasZournalContent) {
    if (fs.existsSync(xoppPath)) await fs.promises.unlink(xoppPath);
    if (fs.existsSync(inkJsonPath)) await fs.promises.unlink(inkJsonPath);
    if (fs.existsSync(annPdfPath)) await fs.promises.unlink(annPdfPath);
    return { annotatedPages: [], exportedFile: 'Annotations cleared', mergedStrokesByPage: Object.create(null), revHash: NO_FILE_REV, refresh, addedReaderIds: [], exportSkipped: false };
  }

  await atomicWriteFile(xoppPath, mergedResult.buffer);
  if (viewer) for (const id of mergedResult.viewerIds) viewer.ownIds.add(id);

  // Clean up legacy .ink.json only after successful .xopp creation
  if (fs.existsSync(inkJsonPath)) {
    try { await fs.promises.unlink(inkJsonPath); } catch (_) { /* ignore */ }
  }

  const finalParsed = parseXoppBufferToStrokes(mergedResult.buffer, { pdfPageCount: dims.length });
  rememberRev(mergedResult.revHash, finalParsed.strokesByPage);
  const fromViewer = new Set(mergedResult.viewerIds);
  const addedReaderIds = known === null ? [] : readerStrokeIds(finalParsed.strokesByPage)
    .filter((id) => !known.has(id) && !fromViewer.has(id));
  const annotatedPages = Object.keys(finalParsed.strokesByPage || {})
    .filter((k) => Array.isArray(finalParsed.strokesByPage[k]) && finalParsed.strokesByPage[k].length > 0)
    .map(Number)
    .sort((a, b) => a - b);

  let exportedFile = null;
  const exportSkipped = exportPdf && finalParsed.needsZournalExport;
  if (exportSkipped) {
    // The reader would drop text, images or extra pages from Zournal++'s export.
    exportedFile = `${path.basename(xoppPath)} (Zournal++ updates ${path.basename(annPdfPath)})`;
  } else if (exportPdf) {
    const outPath = await exportAnnotatedPdf(pdfPath, finalParsed.strokesByPage);
    exportedFile = path.basename(outPath);
  }
  return {
    annotatedPages,
    exportedFile,
    exportSkipped,
    mergedStrokesByPage: finalParsed.strokesByPage,
    revHash: mergedResult.revHash,
    refresh,
    addedReaderIds,
  };
}

/** viewer: { baseRev, ownIds } of the viewer that drew the strokes, see knownReaderIds. */
function saveInkFiles(pdfPath, strokesByPage, exportPdf = true, viewer = null) {
  return enqueuePdfWrite(pdfPath, () => saveInkFilesUnlocked(pdfPath, strokesByPage, exportPdf, viewer));
}

function normalizeCandidatePath(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let p = raw.trim();
  if (!p) return null;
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

  if (typeof findWorkspacePdf === 'function') {
    for (const base of cleanNames) {
      try {
        const found = await findWorkspacePdf(base, sizeHints.get(base.toLowerCase()));
        if (found && fs.existsSync(found)) return found;
      } catch (_) { /* ignore */ }
    }
  }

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

function encodeWsCloseFrame(code) {
  return Buffer.from([0x88, 0x02, code >> 8, code & 0xff]);
}

function encodeWsPongFrame(payload) {
  const len = Math.min(125, payload.length);
  const header = Buffer.alloc(2);
  header[0] = 0x8a;
  header[1] = len;
  return Buffer.concat([header, payload.subarray(0, len)]);
}

/**
 * Incremental RFC 6455 reader for client frames. Returns a function that takes
 * raw socket chunks. Browsers split large messages into a text frame plus
 * continuation frames, with control frames allowed in between, so a message is
 * delivered only once its final fragment has arrived.
 * After onClose or onError all further input is ignored.
 */
function createWsFrameReader({ onText, onPing, onClose, onError, maxMessageBytes = MAX_WS_MESSAGE_BYTES }) {
  let chunks = [];
  let buffered = 0;
  let needed = 2;
  let fragments = null; // payloads of the unfinished message, or null
  let fragmentBytes = 0;
  let done = false;

  const fail = (code, reason) => {
    done = true;
    chunks = [];
    fragments = null;
    onError(code, reason);
  };

  return function push(chunk) {
    if (done) return;
    chunks.push(chunk);
    buffered += chunk.length;
    if (buffered < needed) return;
    let buf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, buffered);

    // Parse every complete frame, then keep the rest and how much more is needed.
    needed = 2;
    while (buf.length >= needed) {
      const fin = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const isControl = opcode >= 0x8;
      let len = buf[1] & 0x7f;

      if ((buf[0] & 0x70) !== 0) return fail(1002, 'Unsupported frame flags');
      if ((buf[1] & 0x80) === 0) return fail(1002, 'Unmasked client frame');
      if (isControl && (!fin || len > 125)) return fail(1002, 'Invalid control frame');

      let offset = 2;
      if (len === 126) offset = 4;
      else if (len === 127) offset = 10;
      if (buf.length < offset) {
        needed = offset;
        break;
      }
      if (offset === 4) len = buf.readUInt16BE(2);
      else if (offset === 10) len = Number(buf.readBigUInt64BE(2));

      if (!isControl) {
        if (opcode > 0x2) return fail(1002, 'Unknown frame type');
        if (opcode === 0x2) return fail(1003, 'Binary messages are not supported');
        if ((opcode === 0x0) !== (fragments !== null)) return fail(1002, 'Unexpected message fragment');
        if (fragmentBytes + len > maxMessageBytes) return fail(1009, 'Message is too large');
      }

      const frameEnd = offset + 4 + len;
      if (buf.length < frameEnd) {
        needed = frameEnd;
        break;
      }
      const payload = Buffer.from(buf.subarray(offset + 4, frameEnd));
      for (let i = 0; i < len; i++) payload[i] ^= buf[offset + (i & 3)];
      buf = buf.subarray(frameEnd);

      if (opcode === 0x8) {
        done = true;
        chunks = [];
        onClose();
        return;
      }
      if (opcode === 0x9) {
        onPing(payload);
      } else if (!isControl) {
        if (!fragments) fragments = [];
        fragments.push(payload);
        fragmentBytes += len;
        if (fin) {
          const text = Buffer.concat(fragments, fragmentBytes).toString('utf8');
          fragments = null;
          fragmentBytes = 0;
          onText(text);
        }
      }
    }
    chunks = [buf];
    buffered = buf.length;
  };
}

/**
 * Browsers let any page connect to a WebSocket on this computer, but they tell the server which page it is. Only the viewer may:
 * it comes from a web server on this computer, too. Zournal++ is no browser and names no page.
 */
function isAllowedOrigin(origin) {
  if (origin === undefined) return true;
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname);
  } catch (_) {
    return false; // "null", for example a page from a file
  }
}

function startInkServer(port = INK_WS_PORT, hooks = {}) {
  /** Newest unsaved ink per PDF. @type {Map<string, { strokesByPage: object, viewer: { baseRev: any, ownIds: Set<string> } }>} */
  const ramDrafts = new Map();
  /** Connections per PDF. @type {Map<string, Set<{ socket: object, pdfPath: string, lastRev: any, ownIds: Set<string> }>>} */
  const socketsByPdf = new Map();
  /** @type {Map<string, NodeJS.Timeout>} */
  const closeTimers = new Map();
  /** @type {Map<string, { watcher: fs.FSWatcher, timer: NodeJS.Timeout|null, xoppNameLower: string }>} */
  const xoppWatchersByPdf = new Map();

  /** Forget a draft once it is on disk, but keep a newer one that arrived meanwhile. */
  function dropDraft(pdfPath, draft) {
    if (ramDrafts.get(pdfPath) === draft) ramDrafts.delete(pdfPath);
  }

  async function processExternalXoppChange(pdfPath) {
    const xoppPath = getXoppPath(pdfPath);
    if (!socketsByPdf.has(pdfPath)) return;

    await flushPdfQueue(pdfPath);

    let pdfPageCount = null;
    try {
      const dims = await getPdfPageDims(pdfPath);
      pdfPageCount = dims.length;
    } catch (_) { /* ignore */ }

    let loaded;
    try {
      loaded = await readXoppWithRetry(xoppPath, pdfPageCount);
    } catch (_) {
      return;
    }

    const revHash = loaded.exists ? loaded.parsed.revHash : NO_FILE_REV;
    const { strokesByPage } = loaded.parsed;
    if (loaded.exists) rememberRev(revHash, strokesByPage);
    for (const meta of socketsByPdf.get(pdfPath) || []) {
      // A viewer that saved this revision itself already has it.
      if (meta.lastRev === revHash || !meta.socket.writable) continue;
      const known = knownReaderIds({ baseRev: meta.lastRev, ownIds: meta.ownIds });
      const addedReaderIds = readerStrokeIds(strokesByPage).filter((id) => !known || !known.has(id));
      meta.lastRev = revHash;
      meta.socket.write(encodeWsTextFrame(JSON.stringify({
        type: 'external_ink_updated', strokesByPage, revHash, addedReaderIds,
      })));
    }
  }

  function ensureXoppWatcher(pdfPath) {
    if (xoppWatchersByPdf.has(pdfPath)) return;
    const dir = path.dirname(pdfPath);
    const xoppPath = getXoppPath(pdfPath);
    const xoppNameLower = path.basename(xoppPath).toLowerCase();
    try {
      const entry = { watcher: null, timer: null, xoppNameLower };
      entry.watcher = fs.watch(dir, (_eventType, filename) => {
        if (!filename) return;
        if (String(filename).toLowerCase() !== xoppNameLower) return;
        // Trailing-edge debounce: reset timer on every event so the FINAL stroke ALWAYS fires!
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          entry.timer = null;
          void processExternalXoppChange(pdfPath);
        }, 180);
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

  async function handleMessage(msg, sockMeta) {
    if (msg.type === 'synctex_goto') {
      const targetFile = typeof msg.file === 'string' ? msg.file.trim() : '';
      const targetLine = Math.max(1, Number(msg.line) || 1);
      const targetCol = Math.max(0, Number(msg.column) || 0);
      if (!targetFile) {
        return { type: 'error', message: 'Missing file in synctex_goto' };
      }
      if (typeof hooks.onSyncTexGoto === 'function') {
        const ok = await hooks.onSyncTexGoto(targetFile, targetLine, targetCol);
        return ok
          ? { type: 'synctex_ok', file: targetFile, line: targetLine }
          : { type: 'error', message: 'Could not open target .tex file' };
      }
      return { type: 'error', message: 'SyncTeX jump hook unavailable' };
    }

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

    if (sockMeta.pdfPath !== pdfPath) {
      if (sockMeta.pdfPath && socketsByPdf.has(sockMeta.pdfPath)) {
        socketsByPdf.get(sockMeta.pdfPath).delete(sockMeta);
      }
      sockMeta.pdfPath = pdfPath;
      sockMeta.lastRev = null;
      sockMeta.ownIds = new Set();
      if (!socketsByPdf.has(pdfPath)) socketsByPdf.set(pdfPath, new Set());
      socketsByPdf.get(pdfPath).add(sockMeta);
      ensureXoppWatcher(pdfPath);
    }
    if (closeTimers.has(pdfPath)) {
      clearTimeout(closeTimers.get(pdfPath));
      closeTimers.delete(pdfPath);
    }

    if (msg.type === 'open_in_zournal') {
      await flushPdfQueue(pdfPath);
      const draft = ramDrafts.get(pdfPath);
      if (draft) {
        await saveInkFiles(pdfPath, draft.strokesByPage, true, draft.viewer);
        dropDraft(pdfPath, draft);
      }
      if (typeof hooks.onOpenInZournal === 'function') {
        const ok = await hooks.onOpenInZournal(pdfPath, Number(msg.page) || 1);
        if (ok) return { type: 'opened_in_zournal' };
        return { type: 'error', message: 'Zournal++ executable not found — run register-zournalpp.ps1' };
      }
      return { type: 'error', message: 'Zournal++ bridge unavailable' };
    }

    if (msg.type === 'load_ink') {
      // Wait for any in-flight save to finish before reading disk!
      await flushPdfQueue(pdfPath);

      const dims = await getPdfPageDims(pdfPath);
      const xoppPath = getXoppPath(pdfPath);
      const inkJsonPath = getInkJsonPath(pdfPath);
      const annPdfPath = getAnnotatedPdfPath(pdfPath);

      const draft = ramDrafts.get(pdfPath);
      let loaded;
      try {
        loaded = await readXoppWithRetry(xoppPath, dims.length);
      } catch (_) {
        // Never report this as "no ink": the viewer would later save over the file.
        if (draft) {
          return { type: 'loaded_ink', strokesByPage: draft.strokesByPage, isDirtyDraft: true, revHash: draft.viewer.baseRev };
        }
        return { type: 'error', message: `Could not read ${path.basename(xoppPath)}. Its ink is safe; press F5 to load it again.` };
      }

      const revHash = loaded.exists ? loaded.parsed.revHash : NO_FILE_REV;
      sockMeta.lastRev = revHash;
      if (loaded.exists) {
        rememberRev(revHash, loaded.parsed.strokesByPage);
        return {
          type: 'loaded_ink',
          strokesByPage: draft ? applyDraft(loaded.rawBuf, pdfPath, dims, draft) : loaded.parsed.strokesByPage,
          isDirtyDraft: Boolean(draft),
          revHash,
        };
      }

      if (draft) {
        return { type: 'loaded_ink', strokesByPage: draft.strokesByPage, isDirtyDraft: true, revHash };
      }

      // One-time legacy .ink.json fallback ONLY when <doc>.xopp does NOT exist
      if (fs.existsSync(inkJsonPath)) {
        if (!fs.existsSync(annPdfPath)) {
          try { await fs.promises.unlink(inkJsonPath); } catch (_) { /* ignore */ }
          return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false, revHash };
        }
        try {
          const parsed = JSON.parse(await fs.promises.readFile(inkJsonPath, 'utf8'));
          const migrated = Object.create(null);
          for (const [k, list] of Object.entries(parsed.strokesByPage || {})) {
            if (!Array.isArray(list)) continue;
            migrated[k] = list.map((s) => ({ ...s, origin: 'pdf-reader' }));
          }
          return { type: 'loaded_ink', strokesByPage: migrated, isDirtyDraft: false, revHash };
        } catch (_) {
          return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false, revHash };
        }
      }
      return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false, revHash };
    }

    const viewer = { baseRev: msg.baseRev, ownIds: sockMeta.ownIds };

    if (msg.type === 'sync_draft') {
      if (msg.dirty) ramDrafts.set(pdfPath, { strokesByPage: msg.strokesByPage || {}, viewer });
      else ramDrafts.delete(pdfPath);
      return null;
    }

    if (msg.type === 'save_ink') {
      // Kept as the draft until it is on disk, so a failed save loses nothing.
      const draft = { strokesByPage: msg.strokesByPage || {}, viewer };
      ramDrafts.set(pdfPath, draft);
      const res = await saveInkFiles(pdfPath, draft.strokesByPage, msg.exportPdf !== false, viewer);
      dropDraft(pdfPath, draft);
      sockMeta.lastRev = res.revHash;
      return {
        type: 'saved_ink',
        annotatedPages: res.annotatedPages,
        exportedFile: msg.notify ? res.exportedFile : null,
        strokesByPage: res.mergedStrokesByPage,
        revHash: res.revHash,
        refresh: res.refresh,
        addedReaderIds: res.addedReaderIds,
        editSeq: msg.editSeq,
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
    if (!isAllowedOrigin(req.headers.origin)) {
      socket.on('error', () => { /* the browser may close first */ });
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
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
    const sockMeta = { socket, pdfPath: null, lastRev: null, ownIds: new Set() };
    const sendJson = (obj) => {
      if (socket.writable) socket.write(encodeWsTextFrame(JSON.stringify(obj)));
    };

    socket.on('data', createWsFrameReader({
      onText(text) {
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch (_) {
          return;
        }
        handleMessage(parsed, sockMeta)
          .then((reply) => { if (reply) sendJson(reply); })
          .catch((err) => sendJson({ type: 'error', message: String(err.message || err) }));
      },
      onPing(payload) {
        if (socket.writable) socket.write(encodeWsPongFrame(payload));
      },
      onClose() {
        socket.end(encodeWsCloseFrame(1000));
      },
      onError(code, reason) {
        sendJson({ type: 'error', message: `Ink connection closed: ${reason}` });
        socket.end(encodeWsCloseFrame(code));
      },
    }));

    const cleanup = () => {
      allSockets.delete(socket);
      const pdfPath = sockMeta.pdfPath;
      if (!pdfPath) return;
      const set = socketsByPdf.get(pdfPath);
      if (set) {
        set.delete(sockMeta);
        if (set.size === 0) {
          socketsByPdf.delete(pdfPath);
          releaseXoppWatcher(pdfPath);
          if (ramDrafts.has(pdfPath) && typeof hooks.onUnsavedClose === 'function') {
            const timer = setTimeout(async () => {
              closeTimers.delete(pdfPath);
              const draft = ramDrafts.get(pdfPath);
              if (!draft || socketsByPdf.has(pdfPath)) return;
              try {
                await hooks.onUnsavedClose(pdfPath, draft.strokesByPage, draft.viewer);
                dropDraft(pdfPath, draft);
              } catch (_) { /* the draft stays, so reopening the PDF restores it */ }
            }, 450);
            closeTimers.set(pdfPath, timer);
          }
        }
      }
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
    // A viewer that crashes sends no close frame. HTTP sockets stay half-open then,
    // and without this its last ink would never be saved.
    socket.on('end', () => socket.end());
  });

  // The port belongs to the editor window that was opened first, and the viewers of all windows connect to it. When it is closed,
  // another window has to take over: without that, ink in their viewers would no longer be saved. This connection to it tells when.
  let disposed = false;
  let currentOwner = null;
  let takeOverTimer = null;
  let takeOverDelay = 0;

  function waitForPort() {
    const since = Date.now();
    currentOwner = net.connect(port, '127.0.0.1', () => {
      currentOwner.write(
        'GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
        `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\n\r\n`
      );
    });
    currentOwner.resume();
    currentOwner.on('error', () => { /* followed by close */ });
    currentOwner.once('close', () => {
      currentOwner = null;
      if (disposed) return;
      // Another program that has the port may close the connection at once
      takeOverDelay = Date.now() - since > 5000 ? 250 : Math.min(Math.max(250, takeOverDelay * 2), 60000);
      takeOverTimer = setTimeout(() => server.listen(port, '127.0.0.1'), takeOverDelay);
    });
  }

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && !disposed) waitForPort();
  });

  server.listen(port, '127.0.0.1');

  return {
    server,
    dispose() {
      disposed = true;
      clearTimeout(takeOverTimer);
      if (currentOwner) currentOwner.destroy();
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

/** Zournal++ listens here for the current Windows user (SyncTexClient::listenForEditor) */
function zournalPipeName() {
  return `\\\\.\\pipe\\zournalpp-editor-${os.userInfo().username}`;
}

/**
 * Asks a running Zournal++ to show the place of a source line in the open PDF. Line and column count from 1. Resolves to
 * false if Zournal++ is not running, or has no tab with a PDF that was made from this file; that is no error.
 */
function requestZournalForwardSearch({ file, line, column }, pipeName = zournalPipeName()) {
  if (process.platform !== 'win32' || !path.isAbsolute(file || '') || /[\r\n]/.test(file)) return Promise.resolve(false);
  return new Promise((resolve) => {
    const socket = net.connect(pipeName);
    let connected = false;
    let answer = '';
    const finish = (shown) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(shown);
    };
    // An older Zournal++ closes the connection without an answer
    const timer = setTimeout(() => finish(connected), 4000);
    socket.on('error', () => finish(connected));
    socket.once('close', () => finish(connected));
    socket.on('data', (chunk) => {
      answer += chunk;
      if (answer.includes('\n')) finish(!answer.startsWith('not-open'));
    });
    socket.once('connect', () => {
      connected = true;
      socket.write(`synctex-forward\t${line}\t${column}\t${file}\n`);
    });
  });
}

/**
 * True if the LaTeX Workshop PDF Reader shows the PDF of the current document: in a tab, a window of its own or a browser.
 * LaTeX Workshop has no command that tells, and its jump opens the reader if it is closed. So this looks at the same list of
 * open readers as that jump, and at the tabs: one that was restored but not shown yet is not in the list.
 */
function isPdfReaderOpen(vscode, modules = require.cache) {
  const extension = vscode.extensions.getExtension('James-Yu.latex-workshop');
  if (!extension) return false;
  const viewer = vscode.workspace.getConfiguration('latex-workshop').get('view.pdf.viewer');
  if (viewer === 'external') return true; // Another program: whether it is open is not known here
  const tabs = vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter((tab) => String(tab.input?.viewType).includes('latex-workshop-pdf'));
  const loaded = (name) => {
    const file = path.join(extension.extensionPath, 'out', 'src', name).toLowerCase();
    return modules[Object.keys(modules).find((key) => key.toLowerCase() === file)].exports;
  };
  try {
    const { lw } = loaded('lw.js');
    const pdf = lw.file.toUri(lw.file.getPdfPath(lw.root.file.path));
    if (loaded('preview/viewer/pdfviewermanager.js').getClients(pdf)?.size > 0) return true;
    const same = (uri) => uri.toString(true).toLowerCase() === pdf.toString(true).toLowerCase();
    return tabs.some((tab) => (tab.input.uri ? same(tab.input.uri) : tab.label === path.basename(pdf.fsPath)));
  } catch (_) {
    // Not loaded yet, or a version that is built differently
    return tabs.length > 0 || viewer === 'browser';
  }
}

module.exports = {
  INK_WS_PORT,
  MAX_WS_MESSAGE_BYTES,
  createWsFrameReader,
  startInkServer,
  exportAnnotatedPdf,
  saveInkFiles,
  flushPdfQueue,
  pdfUriToLocalPath,
  resolveDroppedPdfPath,
  requestZournalForwardSearch,
  isPdfReaderOpen,
};
