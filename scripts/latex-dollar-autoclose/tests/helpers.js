/* Shared fixtures for the reader ink tests: temp folders, .xopp builders and a
   small WebSocket client that can also send raw or fragmented frames. */
'use strict';

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const zlib = require('zlib');

const { startInkServer } = require('../ink-server');
const codec = require('../xopp-codec');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const TEMPLATES = path.join(REPO_ROOT, 'templates');
const PAGE_W = 595.28;
const PAGE_H = 841.89;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Temp folder that is removed when the test ends. */
function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  return dir;
}

/** Copy a template PDF into a temp folder and return every path the tests need. */
function tempDoc(t, template = 'Summary(English).pdf', name = 'doc') {
  const dir = tempDir(t);
  const pdf = path.join(dir, `${name}.pdf`);
  fs.copyFileSync(path.join(TEMPLATES, template), pdf);
  return {
    dir,
    pdf,
    uri: pathToFileURL(pdf).href,
    xopp: codec.getXoppPath(pdf),
    annotated: path.join(dir, `${name}_annotated.pdf`),
  };
}

function pageXml(pageNo, inner, { first = pageNo === 1, pdfName = 'doc.pdf' } = {}) {
  const file = first ? ` domain="absolute" filename="${pdfName}"` : '';
  return `<page width="${PAGE_W}" height="${PAGE_H}">\n<background type="pdf"${file} pageno="${pageNo}"/>\n${inner}\n</page>\n`;
}

function solidPageXml(inner) {
  return `<page width="${PAGE_W}" height="${PAGE_H}">\n<background type="solid" color="#ffffffff" style="graph"/>\n${inner}\n</page>\n`;
}

function gzipXopp(pagesXml) {
  return zlib.gzipSync(Buffer.from(`<?xml version="1.0" standalone="no"?>\n<xournal creator="Zournal++" fileversion="4">\n<title>Fixture</title>\n${pagesXml}</xournal>\n`, 'utf8'));
}

const xmlOf = (buf) => zlib.gunzipSync(buf).toString('utf8');
const xmlOfFile = (file) => xmlOf(fs.readFileSync(file));

const dims = (n) => Array.from({ length: n }, () => ({ width: PAGE_W, height: PAGE_H }));

/** A stroke as the viewer sends it (coordinates normalised to 0..1000). */
function readerStroke(id, y, extra = {}) {
  return {
    id, origin: 'pdf-reader', tool: 'pen', color: '#1971c2', width: 2.2, opacity: 1,
    points: [[100, y], [400, y]], ...extra,
  };
}

/** Enough strokes to make one save message larger than `minBytes`. */
function strokesOfSize(minBytes) {
  const list = [];
  let size = 0;
  for (let i = 0; size < minBytes; i++) {
    const points = Array.from({ length: 60 }, (_, k) => [100 + k * 5.123, 100 + ((i * 7) % 800) + k * 0.011]);
    const s = readerStroke(`big_${i}`, 0, { points });
    size += JSON.stringify(s).length + 1;
    list.push(s);
  }
  return list;
}

function strokesOn(xoppFile, pageNo, origin) {
  const list = codec.readXoppToStrokes(xoppFile).strokesByPage[pageNo] || [];
  return origin ? list.filter((s) => s.origin === origin) : list;
}

/** Start the ink server on a free port; it is disposed when the test ends. */
async function startServer(t, hooks = {}) {
  const bridge = startInkServer(0, hooks);
  if (!bridge.server.listening) await new Promise((r) => bridge.server.once('listening', r));
  t.after(() => bridge.dispose());
  return { bridge, port: bridge.server.address().port };
}

/** One masked client frame. `fin` and `opcode` are free so tests can fragment. */
function clientFrame(payload, { opcode = 0x1, fin = true, masked = true } = {}) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');
  const len = data.length;
  const maskBit = masked ? 0x80 : 0;
  let header;
  if (len < 126) {
    header = Buffer.from([0, maskBit | len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = maskBit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = maskBit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = (fin ? 0x80 : 0) | opcode;
  if (!masked) return Buffer.concat([header, data]);
  const mask = crypto.randomBytes(4);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = data[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, body]);
}

/** Connect a client. Text frames land in `messages`, control frames in `controls`. */
function connect(t, port) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        'Sec-WebSocket-Version': '13',
      },
    });
    req.on('error', reject);
    req.on('upgrade', (_res, socket) => {
      const messages = [];
      const controls = [];
      const waiters = new Set();
      const wake = () => { for (const w of waiters) w(); };
      let buf = Buffer.alloc(0);
      let closed = false;

      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          const opcode = buf[0] & 0x0f;
          let len = buf[1] & 0x7f;
          let off = 2;
          if (len === 126) {
            if (buf.length < 4) return;
            len = buf.readUInt16BE(2);
            off = 4;
          } else if (len === 127) {
            if (buf.length < 10) return;
            len = Number(buf.readBigUInt64BE(2));
            off = 10;
          }
          if (buf.length < off + len) return;
          const payload = buf.subarray(off, off + len);
          buf = buf.subarray(off + len);
          if (opcode === 0x1) {
            messages.push(JSON.parse(payload.toString('utf8')));
          } else {
            const code = opcode === 0x8 && payload.length >= 2 ? payload.readUInt16BE(0) : null;
            controls.push({ opcode, code, payload: Buffer.from(payload) });
          }
          wake();
        }
      });
      socket.on('error', () => { /* the server may reset a rejected connection */ });
      socket.on('close', () => { closed = true; wake(); });
      t.after(() => socket.destroy());

      const until = (what, find, timeoutMs = 6000) => new Promise((res, rej) => {
        let timer = null;
        const check = () => {
          const hit = find();
          if (!hit) return;
          clearTimeout(timer);
          waiters.delete(check);
          res(hit);
        };
        timer = setTimeout(() => {
          waiters.delete(check);
          rej(new Error(`Timed out waiting for ${what}`));
        }, timeoutMs);
        waiters.add(check);
        check();
      });

      resolve({
        socket,
        messages,
        controls,
        send: (obj) => socket.write(clientFrame(JSON.stringify(obj))),
        sendRaw: (bytes) => socket.write(bytes),
        waitFor: (type, timeoutMs) => until(type, () => messages.find((m) => m.type === type), timeoutMs),
        waitUntil: (what, pred, timeoutMs) => until(what, () => messages.find(pred), timeoutMs),
        waitForControl: (opcode, timeoutMs) => until(`control frame ${opcode}`, () => controls.find((c) => c.opcode === opcode), timeoutMs),
        waitForClose: (timeoutMs) => until('close', () => closed, timeoutMs),
        clear: () => { messages.length = 0; },
      });
    });
    req.end();
  });
}

/** Zournal++ build used by the optional checks: $ZOURNAL_EXE or a sibling checkout. */
function findZournalExe() {
  const candidates = [
    process.env.ZOURNAL_EXE,
    path.join(path.dirname(REPO_ROOT), 'Zournal', 'build', 'dist', 'bin', 'Zournal++.exe'),
  ];
  return candidates.find((c) => c && fs.existsSync(c)) || null;
}

/** Run Zournal++ headless with a throwaway profile. */
function runZournal(exe, args, dir) {
  const profile = path.join(dir, 'zournal-profile');
  const env = { ...process.env };
  for (const kind of ['CONFIG', 'CACHE', 'DATA']) {
    env[`XDG_${kind}_HOME`] = path.join(profile, kind.toLowerCase());
    fs.mkdirSync(env[`XDG_${kind}_HOME`], { recursive: true });
  }
  return execFileSync(exe, args, { env, stdio: 'pipe', timeout: 60000 });
}

module.exports = {
  codec,
  clientFrame,
  connect,
  dims,
  findZournalExe,
  gzipXopp,
  pageXml,
  readerStroke,
  runZournal,
  sleep,
  solidPageXml,
  startServer,
  strokesOfSize,
  strokesOn,
  tempDir,
  tempDoc,
  xmlOf,
  xmlOfFile,
};
