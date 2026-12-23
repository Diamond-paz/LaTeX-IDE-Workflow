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
      // Adaptive dark/light black ink always exports as crisp charcoal black on white paper!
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
  await fs.promises.writeFile(outPath, outBytes);
  return outPath;
}

async function saveInkFiles(pdfPath, strokesByPage, exportPdf = true) {
  const inkJsonPath = getInkJsonPath(pdfPath);
  const annPdfPath = getAnnotatedPdfPath(pdfPath);
  const annotatedPages = Object.keys(strokesByPage || {})
    .filter((k) => Array.isArray(strokesByPage[k]) && strokesByPage[k].length > 0)
    .map(Number)
    .sort((a, b) => a - b);

  if (annotatedPages.length === 0) {
    if (fs.existsSync(inkJsonPath)) await fs.promises.unlink(inkJsonPath);
    if (fs.existsSync(annPdfPath)) await fs.promises.unlink(annPdfPath);
    return { annotatedPages: [], exportedFile: 'Annotations cleared' };
  }

  const payload = {
    version: 1,
    pdfFile: path.basename(pdfPath),
    annotatedPdfFile: path.basename(annPdfPath),
    updatedAt: new Date().toISOString(),
    annotatedPages,
    strokesByPage,
  };
  await fs.promises.writeFile(inkJsonPath, JSON.stringify(payload, null, 2), 'utf8');

  let exportedFile = null;
  if (exportPdf) {
    const outPath = await exportAnnotatedPdf(pdfPath, strokesByPage);
    exportedFile = path.basename(outPath);
  }
  return { annotatedPages, exportedFile };
}

function resolveDroppedPdfPath(targets, names, currentPdfPath, workspaceDirs = []) {
  for (const t of (targets || [])) {
    const p = pdfUriToLocalPath(t);
    if (p && fs.existsSync(p)) return p;
    if (typeof t === 'string' && /\.pdf$/i.test(t) && fs.existsSync(t)) return path.resolve(t);
  }
  const searchDirs = [];
  if (currentPdfPath) searchDirs.push(path.dirname(currentPdfPath));
  for (const d of workspaceDirs) searchDirs.push(d);
  searchDirs.push(path.join(os.homedir(), 'Desktop'));
  searchDirs.push(path.join(os.homedir(), 'Downloads'));

  for (const name of (names || [])) {
    if (!name || typeof name !== 'string') continue;
    const base = path.basename(name);
    for (const dir of searchDirs) {
      if (!dir) continue;
      const cand = path.join(dir, base);
      if (fs.existsSync(cand)) return cand;
    }
  }
  return null;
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

  async function handleMessage(msg, socket, sockMeta) {
    if (msg.type === 'open_pdf') {
      const curPath = pdfUriToLocalPath(msg.currentPdfUri);
      const wsDirs = typeof hooks.getWorkspaceDirs === 'function' ? hooks.getWorkspaceDirs() : [];
      const resolved = resolveDroppedPdfPath(msg.targets, msg.names, curPath, wsDirs);
      if (resolved && typeof hooks.onOpenPdf === 'function') {
        await hooks.onOpenPdf(resolved);
        return { type: 'opened_pdf', name: path.basename(resolved) };
      }
      return { type: 'error', message: 'Drop PDF onto the VS Code tab bar to open' };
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
    }
    if (closeTimers.has(pdfPath)) {
      clearTimeout(closeTimers.get(pdfPath));
      closeTimers.delete(pdfPath);
    }

    if (msg.type === 'load_ink') {
      // If an unsaved RAM draft exists (e.g. from Ctrl+S LaTeX reload), restore it!
      const draft = ramDrafts.get(pdfPath);
      if (draft && draft.dirty) {
        return { type: 'loaded_ink', strokesByPage: draft.strokesByPage, isDirtyDraft: true };
      }

      const inkJsonPath = getInkJsonPath(pdfPath);
      const annPdfPath = getAnnotatedPdfPath(pdfPath);
      if (!fs.existsSync(inkJsonPath)) {
        return { type: 'loaded_ink', strokesByPage: {}, isDirtyDraft: false };
      }
      // Bug fix: if user deleted <doc>_annotated.pdf, also clean up orphaned <doc>.ink.json!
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
