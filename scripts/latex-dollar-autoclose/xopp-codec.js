/* ==========================================================================
   xopp-codec.js — Lossless Bidirectional Xournal++ (.xopp) Codec
   for Shared Zournal++ <-> LaTeX Workshop PDF Reader Annotation Sync

   Guarantees:
   - Byte-for-byte preservation of untouched <page>, <background>, <layer>,
     <stroke> (including full pressure width="..." arrays, capStyle, fn, ts,
     fill, style), <text>, <image>, and <teximage> nodes authored in Zournal++.
   - Strict PDF page mapping by <background type="pdf" ... pageno="N"/>
     (1-based N). Non-PDF inserted pages (type="solid", etc.) and out-of-range
     pageno values are hidden from the PDF viewer AND preserved verbatim in
     their exact order on write.
   - PDF Reader strokes live strictly inside a standard <layer name="PDF Reader">
     node (100% native Xournal++ XML verified against LoadHandler.cpp).
   - Ownership: the reader owns only plain pen and highlighter strokes in that
     layer. Everything else found there was made in Zournal++ and is copied
     verbatim. Reader strokes are matched by content (see strokeFingerprint), so
     untouched ones are copied verbatim too.
   ========================================================================== */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PDF_READER_LAYER_NAME = 'PDF Reader';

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

function unescapeXml(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrStr) {
  const out = Object.create(null);
  const re = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrStr || '')) !== null) {
    out[m[1]] = unescapeXml(m[2]);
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

function computeBufferHash(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function inflateXoppBuffer(rawBuf) {
  if (!rawBuf || rawBuf.length === 0) {
    throw new Error('Empty .xopp file');
  }
  if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
    return zlib.gunzipSync(rawBuf).toString('utf8');
  }
  const xml = rawBuf.toString('utf8');
  if (!xml.includes('<xournal')) {
    throw new Error('Invalid .xopp XML header');
  }
  return xml;
}

/**
 * Split layer content into its top-level elements. Stray text or comments
 * between elements are returned with tag null so they are never lost.
 */
function parseLayerElements(bodyXml) {
  const elements = [];
  const xml = bodyXml || '';
  const re = /<([A-Za-z_][\w.:-]*)(?=[\s/>])((?:[^>"]|"[^"]*")*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;
  let lastIdx = 0;
  let m;
  const pushGap = (end) => {
    const gap = xml.slice(lastIdx, end).trim();
    if (gap) elements.push({ tag: null, attrs: Object.create(null), body: '', rawXml: gap });
  };
  while ((m = re.exec(xml)) !== null) {
    pushGap(m.index);
    elements.push({ tag: m[1], attrs: parseAttributes(m[2]), body: m[3] || '', rawXml: m[0] });
    lastIdx = re.lastIndex;
  }
  pushGap(xml.length);
  return elements;
}

/**
 * True for strokes the reader could have written itself: plain pen or highlighter
 * ink with one width. Pressure, dashes, fills, other caps, audio links and
 * whiteout only come from Zournal++.
 */
function isReaderStroke(el) {
  if (el.tag !== 'stroke') return false;
  const { tool = 'pen', capStyle = 'round', style = 'plain', fill, fn, width = '' } = el.attrs;
  return (tool === 'pen' || tool === 'highlighter')
    && capStyle === 'round'
    && style === 'plain'
    && fill === undefined
    && !fn
    && !/\S\s+\S/.test(width)
    && el.body.trim().length > 0;
}

/** True if the reader's PDF export can reproduce this element. */
function isDrawableStroke(el) {
  if (el.tag !== 'stroke') return false;
  const { tool = 'pen', style = 'plain', fill } = el.attrs;
  return (tool === 'pen' || tool === 'highlighter') && style === 'plain' && fill === undefined;
}

/**
 * Content identity of a reader stroke. Covers tool, colour, width and points at
 * the precision the reader writes, and skips what Zournal++ changes when it saves
 * the file again (empty audio fields, number formatting, highlighter opacity).
 */
function strokeFingerprint(el) {
  const { hex } = parseXoppColor(el.attrs.color);
  const width = Number(el.attrs.width).toFixed(2);
  const points = el.body.trim().split(/\s+/).map((v) => Number(v).toFixed(2)).join(' ');
  return crypto.createHash('sha1')
    .update(`${el.attrs.tool || 'pen'}|${hex}|${width}|${points}`)
    .digest('hex')
    .slice(0, 12);
}

/**
 * Split a <page> inner XML into lossless chunks preserving every untouched
 * element and whitespace verbatim. Tracks <layer> nodes and their names.
 */
function parseLayerSegments(innerXml) {
  const segments = [];
  // Attributes are matched lazily and quote-aware, so the "/" of an empty <layer/>
  // is not taken for an attribute (which would swallow the following layer).
  const layerRe = /<layer\b((?:[^>"]|"[^"]*")*?)(?:\/>|>([\s\S]*?)<\/layer>)/g;
  let lastIdx = 0;
  let m;

  while ((m = layerRe.exec(innerXml)) !== null) {
    if (m.index > lastIdx) {
      segments.push({ kind: 'raw', rawXml: innerXml.slice(lastIdx, m.index) });
    }
    const attrs = parseAttributes(m[1]);
    const name = attrs.name || '';
    const isPdfReaderLayer = name === PDF_READER_LAYER_NAME;
    const elements = parseLayerElements(m[2]);
    segments.push({
      kind: 'layer',
      name,
      isPdfReaderLayer,
      elements,
      hasZournalContent: elements.some((el) => !isPdfReaderLayer || !isReaderStroke(el)),
      rawXml: m[0],
    });
    lastIdx = layerRe.lastIndex;
  }

  if (lastIdx < innerXml.length) {
    segments.push({ kind: 'raw', rawXml: innerXml.slice(lastIdx) });
  }
  return segments;
}

/**
 * Parse a full .xopp Buffer into a lossless AST preserving exact raw XML outside
 * edited <layer name="PDF Reader"> sections.
 */
function parseXoppDocument(rawBuf) {
  const xml = inflateXoppBuffer(rawBuf);
  const pageRe = /<page\b([^>]*)>([\s\S]*?)<\/page>/g;

  let preamble = '';
  let epilogue = '';
  const pages = [];
  let lastIdx = 0;
  let m;
  let hasPdfBackgroundDeclaration = false;

  while ((m = pageRe.exec(xml)) !== null) {
    const gap = xml.slice(lastIdx, m.index);
    if (pages.length === 0) {
      preamble = gap;
    } else if (gap.length > 0) {
      pages[pages.length - 1].trailingGap = (pages[pages.length - 1].trailingGap || '') + gap;
    }

    const rawXml = m[0];
    const openTagEnd = rawXml.indexOf('>') + 1;
    const closeTagStart = rawXml.lastIndexOf('</page>');
    const openTag = rawXml.slice(0, openTagEnd);
    const innerXml = m[2];
    const closeTag = rawXml.slice(closeTagStart);

    const pAttrs = parseAttributes(m[1]);
    const width = Math.max(1, parseFloat(pAttrs.width) || 595.28);
    const height = Math.max(1, parseFloat(pAttrs.height) || 841.89);

    const bgMatch = /<background\b([^>]*?)(?:\/>|><\/background>)/.exec(innerXml);
    const bgAttrs = bgMatch ? parseAttributes(bgMatch[1]) : Object.create(null);
    const bgType = String(bgAttrs.type || 'solid').toLowerCase();
    let pdfPageNo = null;
    if (bgType === 'pdf') {
      const parsedNo = parseInt(bgAttrs.pageno, 10);
      if (Number.isInteger(parsedNo) && parsedNo >= 1) {
        pdfPageNo = parsedNo;
      }
      if (bgAttrs.filename) {
        hasPdfBackgroundDeclaration = true;
      }
    }

    const segments = parseLayerSegments(innerXml);
    pages.push({
      rawXml,
      openTag,
      innerXml,
      closeTag,
      trailingGap: '',
      width,
      height,
      bgType,
      pdfPageNo,
      segments,
    });

    lastIdx = pageRe.lastIndex;
  }

  if (pages.length === 0) {
    preamble = xml;
    epilogue = '';
  } else {
    epilogue = xml.slice(lastIdx);
  }

  return { xml, preamble, pages, epilogue, hasPdfBackgroundDeclaration };
}

/**
 * Decide which page of the file stands for each PDF page in the viewer: the
 * first one with that number. Further pages with the same number (duplicated in
 * Zournal++) are extra sheets, like inserted blank pages. Pages past the end of
 * the PDF were left behind by a recompile. The viewer shows neither kind.
 *
 * Returns one entry per page: { pageNo, kind: 'pdf' | 'extra' | 'beyond' }.
 */
function classifyPages(pages, pdfPageCount) {
  const seen = new Set();
  return pages.map((page) => {
    const pageNo = page.pdfPageNo;
    if (page.bgType !== 'pdf' || !Number.isInteger(pageNo) || seen.has(pageNo)) {
      return { pageNo: null, kind: 'extra' };
    }
    seen.add(pageNo);
    return { pageNo, kind: pdfPageCount > 0 && pageNo > pdfPageCount ? 'beyond' : 'pdf' };
  });
}

function parseStrokesFromLayer(layer, pageW, pageH, pageNo, startIdx, readerIds) {
  const list = [];

  for (const el of layer.elements) {
    if (el.tag !== 'stroke') continue;
    const { attrs } = el;
    const toolRaw = (attrs.tool || 'pen').toLowerCase();
    if (toolRaw === 'eraser') continue;
    const tool = toolRaw === 'highlighter' ? 'highlighter' : 'pen';

    const widthTokens = String(attrs.width || '1.41')
      .trim()
      .split(/\s+/)
      .map(Number)
      .filter(Number.isFinite);
    const basePt = widthTokens.length > 0 ? widthTokens[0] : (tool === 'highlighter' ? 12.0 : 1.41);
    const normWidth = Number(Math.max(0.35, (basePt / pageW) * 1000).toFixed(3));

    const { hex, alpha } = parseXoppColor(attrs.color || '#000000');
    const adaptiveInk = tool === 'pen' && isAdaptiveBlackHex(hex);

    const nums = el.body.trim().split(/\s+/).map(Number).filter(Number.isFinite);
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const nx = Number(((nums[i] / pageW) * 1000).toFixed(3));
      const ny = Number(((nums[i + 1] / pageH) * 1000).toFixed(3));
      points.push([nx, ny]);
    }
    if (points.length === 0) continue;

    // Preserve full variable pressure width array when present in .xopp:
    // widthTokens[0] is base width; widthTokens[1..k] are per-segment stroke widths (pt).
    let widths = null;
    if (widthTokens.length > 1) {
      widths = widthTokens.slice(1).map((wPt) => Number(Math.max(0.25, (wPt / pageW) * 1000).toFixed(3)));
    }

    const isReader = layer.isPdfReaderLayer && isReaderStroke(el);
    const origin = isReader ? 'pdf-reader' : 'zournal';
    let id = `xopp_${origin}_${pageNo}_${startIdx + list.length}`;
    if (isReader) {
      // The id carries the content identity, so a later save finds this exact node.
      // Exact copies can only be leftovers of earlier versions, so show one.
      id = `xopp_${origin}_${pageNo}_${strokeFingerprint(el)}`;
      if (readerIds.has(id)) continue;
      readerIds.add(id);
    }

    const strokeObj = {
      id,
      origin,
      tool,
      color: adaptiveInk ? '#1A1D23' : hex,
      adaptiveInk,
      width: normWidth,
      opacity: tool === 'highlighter' ? Math.max(0.16, Math.min(0.65, alpha < 0.99 ? alpha : 0.36)) : 1.0,
      points,
    };
    if (widths && widths.length > 0) {
      strokeObj.widths = widths;
    }
    list.push(strokeObj);
  }

  return list;
}

/**
 * Parse a .xopp Buffer into normalized strokes keyed STRICTLY by 1-based PDF pageno.
 * Non-PDF inserted pages (type="solid", etc.) and out-of-range pageno pages are excluded.
 * needsZournalExport: the file holds content that only Zournal++ can export to PDF.
 */
function parseXoppBufferToStrokes(rawBuf, opts = {}) {
  const doc = parseXoppDocument(rawBuf);
  const places = classifyPages(doc.pages, opts.pdfPageCount);
  const strokesByPage = Object.create(null);
  const pageDims = [];
  let hasNonPdfPages = false;
  let hasZournalContent = false;
  let needsZournalExport = false;

  for (const [i, page] of doc.pages.entries()) {
    const { pageNo: pNo, kind } = places[i];
    if (kind === 'extra') hasNonPdfPages = true;
    const elements = page.segments.flatMap((s) => s.elements || []);
    if (kind === 'extra' || elements.some((el) => kind === 'beyond' || !isDrawableStroke(el))) {
      needsZournalExport = true;
    }
    if (kind !== 'pdf') continue;

    pageDims[pNo - 1] = { width: page.width, height: page.height };
    const collected = [];
    const readerIds = new Set();
    for (const seg of page.segments) {
      if (seg.kind !== 'layer') continue;
      if (seg.hasZournalContent) hasZournalContent = true;
      const parsed = parseStrokesFromLayer(seg, page.width, page.height, pNo, collected.length, readerIds);
      for (const s of parsed) collected.push(s);
    }

    if (collected.length > 0) strokesByPage[pNo] = collected;
  }

  return {
    strokesByPage,
    pageDims,
    revHash: computeBufferHash(rawBuf),
    hasNonPdfPages,
    hasZournalContent,
    needsZournalExport,
  };
}

/**
 * Read a .xopp file from disk and return normalized strokes strictly mapped by PDF pageno.
 */
function readXoppToStrokes(xoppPath, opts = {}) {
  if (!xoppPath || !fs.existsSync(xoppPath)) {
    return { strokesByPage: Object.create(null), pageDims: [], revHash: null, hasNonPdfPages: false, hasZournalContent: false };
  }
  const raw = fs.readFileSync(xoppPath);
  const parsed = parseXoppBufferToStrokes(raw, opts);
  try {
    parsed.mtimeMs = fs.statSync(xoppPath).mtimeMs;
  } catch (_) {
    parsed.mtimeMs = 0;
  }
  return parsed;
}

function serializeStrokeXml(s, pageW, pageH) {
  if (!s || !Array.isArray(s.points) || s.points.length === 0) return '';
  const tool = s.tool === 'highlighter' ? 'highlighter' : 'pen';
  const color = toXoppHexColor(s);

  const basePt = Math.max(0.42, ((Number(s.width) || 2.2) / 1000) * pageW);
  let widthAttr = basePt.toFixed(2);
  if (Array.isArray(s.widths) && s.widths.length > 0) {
    const arr = [basePt.toFixed(2)];
    for (const w of s.widths) {
      arr.push(Math.max(0.35, ((Number(w) || Number(s.width) || 2.2) / 1000) * pageW).toFixed(2));
    }
    widthAttr = arr.join(' ');
  }

  const coords = [];
  for (const pt of s.points) {
    const x = ((Number(pt[0]) || 0) / 1000) * pageW;
    const y = ((Number(pt[1]) || 0) / 1000) * pageH;
    coords.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  if (coords.length === 1) {
    const x0 = ((Number(s.points[0][0]) || 0) / 1000) * pageW;
    const y0 = ((Number(s.points[0][1]) || 0) / 1000) * pageH;
    coords.push(`${(x0 + 0.15).toFixed(2)} ${(y0 + 0.15).toFixed(2)}`);
  }
  return `<stroke tool="${tool}" ts="0ll" fn="" color="${color}" width="${widthAttr}" capStyle="round">${coords.join(' ')}</stroke>`;
}

function readerLayerXml(nodes) {
  if (nodes.length === 0) return '';
  return `<layer name="${PDF_READER_LAYER_NAME}">\n${nodes.join('\n')}\n</layer>`;
}

/**
 * Merge the viewer's strokes into the elements of the reader layer.
 *
 * - Zournal++ elements always stay.
 * - A reader stroke in the file stays, verbatim, while the viewer still has it.
 * - A reader stroke the viewer does not have was erased there, unless its id is
 *   missing from knownIds: then the viewer never received it, and it stays.
 *   Without knownIds the viewer's list is taken as complete.
 * - Strokes that are new to the file go on top, or back into their old place
 *   when an erase was undone.
 *
 * Returns { nodes, viewerIds }: the new XML nodes, and the ids the viewer's
 * strokes have in the file.
 */
function mergeReaderLayer(elements, viewerStrokes, pageNo, pageW, pageH, knownIds = null) {
  const idPrefix = `xopp_pdf-reader_${pageNo}_`;
  const diskIds = elements.map((el) => (isReaderStroke(el) ? idPrefix + strokeFingerprint(el) : null));
  const firstIndex = new Map();
  diskIds.forEach((id, i) => {
    if (id && !firstIndex.has(id)) firstIndex.set(id, i);
  });

  const viewer = new Map(); // id in the file -> { index in elements or undefined, xml }
  for (const s of viewerStrokes) {
    let id = String(s.id || '');
    let xml = null;
    if (!id.startsWith(idPrefix)) {
      xml = serializeStrokeXml(s, pageW, pageH);
      id = idPrefix + strokeFingerprint(parseLayerElements(xml)[0]);
    }
    if (viewer.has(id)) continue;
    const index = firstIndex.get(id);
    if (index === undefined && !xml) xml = serializeStrokeXml(s, pageW, pageH);
    viewer.set(id, { index, xml });
  }

  const staysByItself = (i) => {
    const id = diskIds[i];
    if (id === null) return true;
    return knownIds !== null && !knownIds.has(id) && !viewer.has(id) && firstIndex.get(id) === i;
  };
  const nodes = [];
  let added = [];
  let next = 0;
  const copyOthersUpTo = (end) => {
    for (; next < end; next++) if (staysByItself(next)) nodes.push(elements[next].rawXml);
  };
  for (const { index, xml } of viewer.values()) {
    if (index === undefined) {
      added.push(xml);
      continue;
    }
    copyOthersUpTo(index);
    nodes.push(...added, elements[index].rawXml);
    added = [];
  }
  copyOthersUpTo(elements.length);
  nodes.push(...added);
  return { nodes, viewerIds: [...viewer.keys()] };
}

/**
 * Losslessly merge PDF Reader strokes (grouped strictly by 1-based PDF pageno)
 * into an existing .xopp Buffer (or create a fresh valid .xopp if null).
 * knownIds: reader stroke ids the viewer has received or saved, see mergeReaderLayer.
 *
 * Returns { buffer: Buffer, revHash: string, hasAnyContent: boolean, viewerIds: string[] }
 */
function mergePdfReaderStrokesIntoXopp(existingBufOrNull, pdfPath, pdfPageDims, pdfReaderStrokesByPage, knownIds = null) {
  const bgFilename = path.basename(pdfPath);
  const cleanPdfReader = Object.create(null);
  for (const [k, list] of Object.entries(pdfReaderStrokesByPage || {})) {
    const pNo = Number(k);
    if (!Number.isInteger(pNo) || pNo < 1 || !Array.isArray(list)) continue;
    const filtered = list.filter((s) => s && s.origin !== 'zournal' && Array.isArray(s.points) && s.points.length > 0);
    if (filtered.length > 0) {
      cleanPdfReader[pNo] = filtered;
    }
  }

  const viewerIds = [];
  const mergePage = (elements, pNo, pw, ph) => {
    const merged = mergeReaderLayer(elements, cleanPdfReader[pNo] || [], pNo, pw, ph, knownIds);
    for (const id of merged.viewerIds) viewerIds.push(id);
    return merged.nodes;
  };

  // Case A: Merge losslessly into existing .xopp
  if (existingBufOrNull && existingBufOrNull.length > 0) {
    const doc = parseXoppDocument(existingBufOrNull);
    const handledPdfPages = new Set();
    let hasAnyContent = false;
    let out = doc.preamble;

    const places = classifyPages(doc.pages, (pdfPageDims || []).length);

    for (const [i, page] of doc.pages.entries()) {
      const { pageNo: pNo, kind } = places[i];
      if (kind === 'extra') {
        // Inserted or duplicated page: preserve byte-for-byte verbatim!
        hasAnyContent = true;
        out += page.rawXml + (page.trailingGap || '');
        continue;
      }

      handledPdfPages.add(pNo);
      if (kind === 'beyond' && !cleanPdfReader[pNo]) {
        // The viewer was never given this page, so its silence is not an erase.
        if (page.segments.some((s) => s.kind === 'layer' && s.elements.length > 0)) hasAnyContent = true;
        out += page.rawXml + (page.trailingGap || '');
        continue;
      }
      const readerLayers = page.segments.filter((s) => s.kind === 'layer' && s.isPdfReaderLayer);
      const oldNodes = readerLayers.flatMap((s) => s.elements);
      const newNodes = mergePage(oldNodes, pNo, page.width, page.height);
      const newLayerXml = readerLayerXml(newNodes);

      if (newNodes.length > 0 || page.segments.some((s) => s.hasZournalContent)) {
        hasAnyContent = true;
      }

      const isUnchanged = readerLayers.length <= 1
        && newNodes.length === oldNodes.length
        && newNodes.every((xml, n) => xml === oldNodes[n].rawXml);
      if (isUnchanged) {
        // Untouched page: emit exact original bytes verbatim!
        out += page.rawXml + (page.trailingGap || '');
        continue;
      }

      let innerOut = '';
      if (readerLayers.length > 0) {
        let replaced = false;
        for (const seg of page.segments) {
          if (seg.kind === 'layer' && seg.isPdfReaderLayer) {
            if (!replaced && newLayerXml.length > 0) {
              innerOut += newLayerXml;
              replaced = true;
            }
          } else {
            innerOut += seg.rawXml;
          }
        }
      } else {
        // Preserve EVERY original segment verbatim, then append <layer name="PDF Reader">
        innerOut = page.innerXml;
        if (innerOut.length > 0 && !innerOut.endsWith('\n')) innerOut += '\n';
        innerOut += newLayerXml + '\n';
      }

      out += page.openTag + innerOut + page.closeTag + (page.trailingGap || '');
    }

    // Append any PDF pages that have PDF Reader strokes but weren't yet present in .xopp
    const extraPageNos = Object.keys(cleanPdfReader)
      .map(Number)
      .filter((n) => !handledPdfPages.has(n))
      .sort((a, b) => a - b);

    let bgDeclared = doc.hasPdfBackgroundDeclaration;
    if (extraPageNos.length > 0) {
      hasAnyContent = true;
      let extraXml = '';
      for (const pNo of extraPageNos) {
        const dim = (pdfPageDims && pdfPageDims[pNo - 1]) || { width: 595.28, height: 841.89 };
        const pw = Number(dim.width) || 595.28;
        const ph = Number(dim.height) || 841.89;
        const bgTag = !bgDeclared
          ? `<background type="pdf" domain="absolute" filename="${escapeXml(bgFilename)}" pageno="${pNo}"/>`
          : `<background type="pdf" pageno="${pNo}"/>`;
        bgDeclared = true;
        extraXml += `<page width="${pw.toFixed(2)}" height="${ph.toFixed(2)}">\n${bgTag}\n<layer></layer>\n${readerLayerXml(mergePage([], pNo, pw, ph))}\n</page>\n`;
      }
      const closeIdx = doc.epilogue.lastIndexOf('</xournal>');
      if (closeIdx !== -1) {
        out += doc.epilogue.slice(0, closeIdx) + extraXml + doc.epilogue.slice(closeIdx);
      } else {
        out += extraXml + doc.epilogue;
      }
    } else {
      out += doc.epilogue;
    }

    const buf = zlib.gzipSync(Buffer.from(out, 'utf8'));
    return { buffer: buf, revHash: computeBufferHash(buf), hasAnyContent, viewerIds };
  }

  // Case B: Create a brand-new standard .xopp for pdfPageDims
  const lines = [];
  lines.push('<?xml version="1.0" standalone="no"?>');
  lines.push('<xournal creator="Zournal++ / LaTeX Workshop PDF Reader" fileversion="4">');
  lines.push('<title>Zournal++ document</title>');

  const totalPages = Math.max(1, (pdfPageDims || []).length);
  let hasAnyContent = false;
  let bgDeclared = false;

  for (let i = 0; i < totalPages; i++) {
    const pNo = i + 1;
    const dim = (pdfPageDims && pdfPageDims[i]) || { width: 595.28, height: 841.89 };
    const pw = Number(dim.width) || 595.28;
    const ph = Number(dim.height) || 841.89;
    const prLayer = readerLayerXml(mergePage([], pNo, pw, ph));
    if (prLayer) hasAnyContent = true;

    lines.push(`<page width="${pw.toFixed(2)}" height="${ph.toFixed(2)}">`);
    if (!bgDeclared) {
      lines.push(`<background type="pdf" domain="absolute" filename="${escapeXml(bgFilename)}" pageno="${pNo}"/>`);
      bgDeclared = true;
    } else {
      lines.push(`<background type="pdf" pageno="${pNo}"/>`);
    }
    lines.push('<layer></layer>');
    if (prLayer) lines.push(prLayer);
    lines.push('</page>');
  }

  lines.push('</xournal>');
  const buf = zlib.gzipSync(Buffer.from(lines.join('\n') + '\n', 'utf8'));
  return { buffer: buf, revHash: computeBufferHash(buf), hasAnyContent, viewerIds };
}

function buildXoppBuffer(pdfPath, pageDims, strokesByPage) {
  return mergePdfReaderStrokesIntoXopp(null, pdfPath, pageDims, strokesByPage).buffer;
}

function getXoppPath(pdfPath) {
  return pdfPath.replace(/\.pdf$/i, '.xopp');
}

module.exports = {
  PDF_READER_LAYER_NAME,
  isReaderStroke,
  mergeReaderLayer,
  parseLayerElements,
  strokeFingerprint,
  computeBufferHash,
  parseXoppDocument,
  parseXoppBufferToStrokes,
  readXoppToStrokes,
  mergePdfReaderStrokesIntoXopp,
  buildXoppBuffer,
  getXoppPath,
};
