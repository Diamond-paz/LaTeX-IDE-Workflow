/* ==========================================================================
   xopp-codec.js — Zero-Dependency Bidirectional Xournal++ (.xopp) Codec
   for Shared Zournal++ <-> LaTeX Workshop PDF Reader Annotation Sync
   - Reads standard gzipped XML .xopp files written by Zournal++ / Xournal++
     and converts strokes into normalized [0..1000] page coordinates used by
     doq-ink.js (preserving adaptive black ink, highlighter opacity, widths).
   - Writes valid gzipped XML .xopp files (using domain="absolute" verified
     with Zournal++.exe) so Zournal++ opens and edits VS Code strokes natively!
   ========================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const XOPP_NAMED_COLORS = {
  black: '#000000',
  blue: '#3333cc',
  red: '#ff0000',
  green: '#008000',
  gray: '#808080',
  lightblue: '#00c0ff',
  lightgreen: '#00ff00',
  magenta: '#ff00ff',
  orange: '#ff8000',
  yellow: '#ffff00',
  white: '#ffffff',
};

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttributes(attrStr) {
  const out = Object.create(null);
  const re = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    out[m[1]] = m[2];
  }
  return out;
}

function parseXoppColor(raw) {
  const s = String(raw || '#000000').trim().toLowerCase();
  if (XOPP_NAMED_COLORS[s]) {
    return { hex: XOPP_NAMED_COLORS[s], alpha: 1.0 };
  }
  if (/^#[0-9a-f]{8}$/.test(s)) {
    return {
      hex: `#${s.slice(1, 7)}`,
      alpha: parseInt(s.slice(7, 9), 16) / 255,
    };
  }
  if (/^#[0-9a-f]{6}$/.test(s)) {
    return { hex: s, alpha: 1.0 };
  }
  return { hex: '#000000', alpha: 1.0 };
}

function isAdaptiveBlackHex(hex) {
  const clean = String(hex || '').replace('#', '').toLowerCase();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC <= 42 && (maxC - minC) <= 24;
}

function toXoppHexColor(stroke) {
  if (stroke.adaptiveInk) return '#000000ff';
  const clean = String(stroke.color || '#000000').replace('#', '').toLowerCase();
  const rgb6 = /^[0-9a-f]{6}$/.test(clean) ? clean : '000000';
  const alphaByte = stroke.tool === 'highlighter'
    ? Math.max(16, Math.min(255, Math.round((Number(stroke.opacity) || 0.36) * 255)))
    : 255;
  return `#${rgb6}${alphaByte.toString(16).padStart(2, '0')}`;
}

/**
 * Read a .xopp (gzipped or plain XML) file and return:
 *   { strokesByPage: Record<number, Array<Stroke>>, pageDims: Array<{width, height}> }
 */
function readXoppToStrokes(xoppPath) {
  const result = { strokesByPage: Object.create(null), pageDims: [] };
  if (!xoppPath || !fs.existsSync(xoppPath)) return result;

  const raw = fs.readFileSync(xoppPath);
  if (!raw || raw.length === 0) return result;
  let xml = '';
  if (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
    xml = zlib.gunzipSync(raw).toString('utf8');
  } else {
    xml = raw.toString('utf8');
  }

  const pageRe = /<page\b([^>]*)>([\s\S]*?)<\/page>/g;
  let pageMatch;
  let pageNo = 0;

  while ((pageMatch = pageRe.exec(xml)) !== null) {
    pageNo++;
    const pAttrs = parseAttributes(pageMatch[1]);
    const pageW = Math.max(1, parseFloat(pAttrs.width) || 595.28);
    const pageH = Math.max(1, parseFloat(pAttrs.height) || 841.89);
    result.pageDims.push({ width: pageW, height: pageH });

    const pageBody = pageMatch[2];
    const strokeRe = /<stroke\b([^>]*)>([\s\S]*?)<\/stroke>/g;
    let sMatch;
    const list = [];

    while ((sMatch = strokeRe.exec(pageBody)) !== null) {
      const attrs = parseAttributes(sMatch[1]);
      const toolRaw = (attrs.tool || 'pen').toLowerCase();
      if (toolRaw === 'eraser') continue;
      const tool = toolRaw === 'highlighter' ? 'highlighter' : 'pen';

      const widthTokens = String(attrs.width || '1.41').trim().split(/\s+/).map(Number).filter(Number.isFinite);
      const basePt = widthTokens.length > 0 ? widthTokens[0] : (tool === 'highlighter' ? 12.0 : 1.41);
      const normWidth = Number(Math.max(0.35, (basePt / pageW) * 1000).toFixed(2));

      const { hex, alpha } = parseXoppColor(attrs.color || '#000000');
      const adaptiveInk = tool === 'pen' && isAdaptiveBlackHex(hex);

      const nums = sMatch[2].trim().split(/\s+/).map(Number).filter(Number.isFinite);
      const points = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const nx = Number(((nums[i] / pageW) * 1000).toFixed(2));
        const ny = Number(((nums[i + 1] / pageH) * 1000).toFixed(2));
        points.push([nx, ny]);
      }
      if (points.length === 0) continue;

      list.push({
        id: `xopp_${pageNo}_${list.length}`,
        tool,
        color: adaptiveInk ? '#1A1D23' : hex,
        adaptiveInk,
        width: normWidth,
        opacity: tool === 'highlighter' ? Math.max(0.18, Math.min(0.6, alpha < 0.99 ? alpha : 0.36)) : 1.0,
        points,
      });
    }

    if (list.length > 0) {
      result.strokesByPage[pageNo] = list;
    }
  }

  return result;
}

/**
 * Serialize normalized strokesByPage + PDF page dimensions into a standard gzipped .xopp Buffer.
 * Uses domain="absolute" (strictly compatible with Xournal++ / Zournal++ LoadHandler).
 */
function buildXoppBuffer(pdfPath, pageDims, strokesByPage) {
  const lines = [];
  lines.push('<?xml version="1.0" standalone="no"?>');
  lines.push('<xournal creator="Zournal++ / LaTeX Workshop PDF Reader" fileversion="4">');
  lines.push('<title>Zournal++ document</title>');

  const bgFilename = path.basename(pdfPath);
  const totalPages = Math.max(1, (pageDims || []).length);

  for (let i = 0; i < totalPages; i++) {
    const pageNo = i + 1;
    const dim = pageDims[i] || { width: 595.28, height: 841.89 };
    const pw = Number(dim.width) || 595.28;
    const ph = Number(dim.height) || 841.89;

    lines.push(`<page width="${pw.toFixed(2)}" height="${ph.toFixed(2)}">`);
    if (i === 0) {
      lines.push(`<background type="pdf" domain="absolute" filename="${escapeXml(bgFilename)}" pageno="1"/>`);
    } else {
      lines.push(`<background type="pdf" pageno="${pageNo}"/>`);
    }
    lines.push('<layer>');

    const list = (strokesByPage && strokesByPage[pageNo]) || [];
    for (const s of list) {
      if (!s || !Array.isArray(s.points) || s.points.length === 0) continue;
      const tool = s.tool === 'highlighter' ? 'highlighter' : 'pen';
      const color = toXoppHexColor(s);
      const widthPt = Math.max(0.42, ((Number(s.width) || 2.2) / 1000) * pw);
      const coords = [];
      for (const pt of s.points) {
        const x = ((Number(pt[0]) || 0) / 1000) * pw;
        const y = ((Number(pt[1]) || 0) / 1000) * ph;
        coords.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
      }
      if (coords.length === 1) {
        const x0 = ((Number(s.points[0][0]) || 0) / 1000) * pw;
        const y0 = ((Number(s.points[0][1]) || 0) / 1000) * ph;
        coords.push(`${(x0 + 0.15).toFixed(2)} ${(y0 + 0.15).toFixed(2)}`);
      }
      lines.push(
        `<stroke tool="${tool}" ts="0ll" fn="" color="${color}" width="${widthPt.toFixed(2)}">${coords.join(' ')}</stroke>`
      );
    }

    lines.push('</layer>');
    lines.push('</page>');
  }

  lines.push('</xournal>');
  return zlib.gzipSync(Buffer.from(lines.join('\n') + '\n', 'utf8'));
}

function getXoppPath(pdfPath) {
  return pdfPath.replace(/\.pdf$/i, '.xopp');
}

module.exports = {
  readXoppToStrokes,
  buildXoppBuffer,
  getXoppPath,
};
