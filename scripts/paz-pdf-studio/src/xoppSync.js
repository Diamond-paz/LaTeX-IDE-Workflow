'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PDFDocument, rgb, BlendMode, LineCapStyle, LineJoinStyle } = require('pdf-lib');

/**
 * Normalize a path into a canonical case-insensitive deduplication key (Windows-safe).
 */
function canonicalizePathKey(filePath) {
    if (!filePath) return '';
    let resolved = path.resolve(filePath);
    try {
        if (fs.existsSync(resolved)) {
            resolved = fs.realpathSync(resolved);
        }
    } catch {
        // Fallback to path.resolve if realpath fails
    }
    const normalized = resolved.replace(/\\/g, '/');
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * Conflict-free open resolution matching Zournal Track 1's exact state machine:
 * - Opening doc.pdf when doc.xopp exists -> loads doc.pdf + editable strokes from doc.xopp.
 * - Opening doc_annotated.pdf when sibling doc.pdf + doc.xopp exist and mtime(annotated) <= mtime(xopp) + 5s ->
 *   smart-redirects to sibling doc.pdf + doc.xopp (zero double-baking).
 * - Opening standalone doc_annotated.pdf -> opens in RAM, updates in-place (never creates _annotated_annotated.pdf).
 * - Opening doc.xopp -> extracts referenced background PDF if present.
 */
function resolveOpenTarget(inputPath) {
    const absPath = path.resolve(inputPath);
    const dir = path.dirname(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const stem = path.basename(absPath, path.extname(absPath));

    if (ext === '.pdf') {
        const suffix = '_annotated';
        if (stem.toLowerCase().endsWith(suffix) && stem.length > suffix.length) {
            const baseStem = stem.slice(0, -suffix.length);
            const siblingPdf = path.join(dir, `${baseStem}.pdf`);
            const siblingXopp = path.join(dir, `${baseStem}.xopp`);

            if (fs.existsSync(siblingPdf) && fs.existsSync(siblingXopp)) {
                let xoppIsCurrent = true;
                try {
                    const annMs = fs.statSync(absPath).mtimeMs;
                    const xoppMs = fs.statSync(siblingXopp).mtimeMs;
                    xoppIsCurrent = annMs <= xoppMs + 5000;
                } catch {
                    xoppIsCurrent = true;
                }

                if (xoppIsCurrent) {
                    return {
                        canonicalKey: canonicalizePathKey(siblingPdf),
                        pdfLoadPath: siblingPdf,
                        xoppLoadPath: siblingXopp,
                        xoppTarget: siblingXopp,
                        annotatedPdfTarget: absPath,
                        isPdfBacked: true,
                        isStandaloneAnnotatedPdf: false,
                        displayName: path.basename(siblingPdf),
                    };
                }
                return {
                    canonicalKey: canonicalizePathKey(siblingPdf),
                    pdfLoadPath: absPath,
                    xoppLoadPath: null,
                    xoppTarget: null,
                    annotatedPdfTarget: absPath,
                    isPdfBacked: true,
                    isStandaloneAnnotatedPdf: true,
                    displayName: path.basename(absPath),
                };
            }

            // Standalone *_annotated.pdf
            const standaloneXopp = path.join(dir, `${stem}.xopp`);
            return {
                canonicalKey: canonicalizePathKey(absPath),
                pdfLoadPath: absPath,
                xoppLoadPath: fs.existsSync(standaloneXopp) ? standaloneXopp : null,
                xoppTarget: standaloneXopp,
                annotatedPdfTarget: absPath,
                isPdfBacked: true,
                isStandaloneAnnotatedPdf: true,
                displayName: path.basename(absPath),
            };
        }

        // Standard PDF
        const siblingXopp = path.join(dir, `${stem}.xopp`);
        const annotatedPdf = path.join(dir, `${stem}_annotated.pdf`);
        return {
            canonicalKey: canonicalizePathKey(absPath),
            pdfLoadPath: absPath,
            xoppLoadPath: fs.existsSync(siblingXopp) ? siblingXopp : null,
            xoppTarget: siblingXopp,
            annotatedPdfTarget: annotatedPdf,
            isPdfBacked: true,
            isStandaloneAnnotatedPdf: false,
            displayName: path.basename(absPath),
        };
    }

    if (ext === '.xopp' || ext === '.xoj') {
        const parsedBg = peekXoppPdfBackground(absPath);
        let pdfPath = parsedBg ? resolveRelativeOrAbsolute(dir, parsedBg) : null;
        if (!pdfPath || !fs.existsSync(pdfPath)) {
            const siblingPdf = path.join(dir, `${stem}.pdf`);
            if (fs.existsSync(siblingPdf)) {
                pdfPath = siblingPdf;
            }
        }
        if (pdfPath && fs.existsSync(pdfPath)) {
            const pdfStem = path.basename(pdfPath, path.extname(pdfPath));
            const annotatedPdf = pdfStem.toLowerCase().endsWith('_annotated')
                ? pdfPath
                : path.join(path.dirname(pdfPath), `${pdfStem}_annotated.pdf`);
            return {
                canonicalKey: canonicalizePathKey(pdfPath),
                pdfLoadPath: pdfPath,
                xoppLoadPath: absPath,
                xoppTarget: absPath,
                annotatedPdfTarget: annotatedPdf,
                isPdfBacked: true,
                isStandaloneAnnotatedPdf: false,
                displayName: path.basename(pdfPath),
            };
        }
        return {
            canonicalKey: canonicalizePathKey(absPath),
            pdfLoadPath: null,
            xoppLoadPath: absPath,
            xoppTarget: absPath,
            annotatedPdfTarget: null,
            isPdfBacked: false,
            isStandaloneAnnotatedPdf: false,
            displayName: path.basename(absPath),
        };
    }

    return {
        canonicalKey: canonicalizePathKey(absPath),
        pdfLoadPath: null,
        xoppLoadPath: null,
        xoppTarget: null,
        annotatedPdfTarget: null,
        isPdfBacked: false,
        isStandaloneAnnotatedPdf: false,
        displayName: path.basename(absPath),
    };
}

function resolveRelativeOrAbsolute(baseDir, candidate) {
    if (!candidate) return null;
    if (path.isAbsolute(candidate)) return candidate;
    return path.resolve(baseDir, candidate);
}

function readXoppXml(xoppPath) {
    const raw = fs.readFileSync(xoppPath);
    if (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
        return zlib.gunzipSync(raw).toString('utf8');
    }
    return raw.toString('utf8');
}

function peekXoppPdfBackground(xoppPath) {
    try {
        const xml = readXoppXml(xoppPath);
        const m = xml.match(/<background\b[^>]*type="pdf"[^>]*filename="([^"]+)"/i);
        return m ? decodeXmlEntities(m[1]) : null;
    } catch {
        return null;
    }
}

function decodeXmlEntities(s) {
    return String(s || '')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function encodeXmlEntities(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function parseColorAttr(colorStr) {
    if (!colorStr) return { hex: '#000000', alpha: 1 };
    const named = {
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
    const low = colorStr.trim().toLowerCase();
    if (named[low]) return { hex: named[low], alpha: 1 };
    if (low.startsWith('#')) {
        if (low.length === 9) {
            const alpha = parseInt(low.slice(7, 9), 16) / 255;
            return { hex: low.slice(0, 7), alpha: Number.isFinite(alpha) ? alpha : 1 };
        }
        if (low.length === 7) {
            return { hex: low, alpha: 1 };
        }
    }
    return { hex: '#000000', alpha: 1 };
}

function formatXoppColor(hex, alpha = 1) {
    const clean = (hex || '#000000').replace('#', '').slice(0, 6).padEnd(6, '0').toLowerCase();
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)))
        .toString(16)
        .padStart(2, '0');
    return `#${clean}${a}`;
}

/**
 * Parse a .xopp (gzipped Xournal++ XML) into per-page editable strokes & text annotations.
 * Coordinates are stored in PDF points (top-left origin, matching Xournal++ / Zournal).
 */
function parseXoppAnnotations(xoppPath) {
    const pages = {};
    if (!xoppPath || !fs.existsSync(xoppPath)) {
        return { pages };
    }
    const xml = readXoppXml(xoppPath);
    const pageRegex = /<page\b([^>]*)>([\s\S]*?)<\/page>/gi;
    let pageIdx = 0;
    let pageMatch;

    while ((pageMatch = pageRegex.exec(xml)) !== null) {
        const pageAttrs = pageMatch[1];
        const pageBody = pageMatch[2];
        const wMatch = pageAttrs.match(/\bwidth="([^"]+)"/i);
        const hMatch = pageAttrs.match(/\bheight="([^"]+)"/i);
        const bgMatch = pageBody.match(/<background\b([^>]*)\/>/i);

        let targetPageNo = pageIdx + 1; // 1-indexed
        if (bgMatch) {
            const pagenoMatch = bgMatch[1].match(/\bpageno="(\d+)"/i);
            if (pagenoMatch) {
                targetPageNo = parseInt(pagenoMatch[1], 10);
            }
        }

        const strokes = [];
        const texts = [];

        const strokeRegex = /<stroke\b([^>]*)>([\s\S]*?)<\/stroke>/gi;
        let sm;
        while ((sm = strokeRegex.exec(pageBody)) !== null) {
            const attrs = sm[1];
            const coordsText = sm[2].trim();
            if (!coordsText) continue;

            const toolM = attrs.match(/\btool="([^"]+)"/i);
            const colorM = attrs.match(/\bcolor="([^"]+)"/i);
            const widthM = attrs.match(/\bwidth="([^"]+)"/i);
            const styleM = attrs.match(/\bstyle="([^"]+)"/i);

            const tool = (toolM ? toolM[1] : 'pen').toLowerCase();
            const parsedColor = parseColorAttr(colorM ? colorM[1] : '#000000ff');
            const widths = (widthM ? widthM[1] : '1.41')
                .trim()
                .split(/\s+/)
                .map(Number)
                .filter((n) => Number.isFinite(n));
            const baseWidth = widths[0] || 1.41;

            const nums = coordsText.split(/\s+/).map(Number);
            const pts = [];
            for (let i = 0; i + 1 < nums.length; i += 2) {
                const idx = i / 2;
                const w = widths.length > 1 ? (widths[idx + 1] || baseWidth) : baseWidth;
                pts.push({
                    x: nums[i],
                    y: nums[i + 1],
                    w,
                });
            }
            if (pts.length >= 2) {
                strokes.push({
                    id: `xopp-${targetPageNo}-${strokes.length}`,
                    tool: tool === 'highlighter' ? 'highlighter' : 'pen',
                    color: parsedColor.hex,
                    alpha: tool === 'highlighter' ? Math.min(0.55, parsedColor.alpha || 0.45) : 1,
                    width: baseWidth,
                    lineStyle: styleM ? styleM[1] : 'plain',
                    points: pts,
                });
            }
        }

        const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
        let tm;
        while ((tm = textRegex.exec(pageBody)) !== null) {
            const attrs = tm[1];
            const content = decodeXmlEntities(tm[2]);
            const xM = attrs.match(/\bx="([^"]+)"/i);
            const yM = attrs.match(/\by="([^"]+)"/i);
            const sizeM = attrs.match(/\bsize="([^"]+)"/i);
            const colorM = attrs.match(/\bcolor="([^"]+)"/i);
            const fontM = attrs.match(/\bfont="([^"]+)"/i);
            texts.push({
                id: `xopp-txt-${targetPageNo}-${texts.length}`,
                x: Number(xM ? xM[1] : 0),
                y: Number(yM ? yM[1] : 0),
                size: Number(sizeM ? sizeM[1] : 12),
                font: fontM ? fontM[1] : 'Sans',
                color: parseColorAttr(colorM ? colorM[1] : '#000000ff').hex,
                text: content,
            });
        }

        pages[targetPageNo] = {
            width: Number(wMatch ? wMatch[1] : 612),
            height: Number(hMatch ? hMatch[1] : 792),
            strokes,
            texts,
        };
        pageIdx++;
    }

    return { pages };
}

/**
 * Serialize per-page annotations into a valid Zournal / Xournal++ v4 gzipped .xopp file.
 */
function buildXoppBuffer({ pdfPath, pageDimensions, pagesAnnotations }) {
    const lines = [
        '<?xml version="1.0" standalone="no"?>',
        '<xournal creator="Zournal PDF Studio 1.0" fileversion="4">',
        '<title>Zournal PDF Studio document</title>',
    ];

    const totalPages = pageDimensions.length;
    const pdfFilenameAttr = pdfPath ? encodeXmlEntities(path.basename(pdfPath)) : '';

    for (let i = 0; i < totalPages; i++) {
        const pageNo = i + 1;
        const dim = pageDimensions[i] || { width: 612, height: 792 };
        lines.push(`<page width="${dim.width.toFixed(4)}" height="${dim.height.toFixed(4)}">`);
        if (pdfPath) {
            if (i === 0) {
                lines.push(`<background type="pdf" domain="absolute" filename="${pdfFilenameAttr}" pageno="1"/>`);
            } else {
                lines.push(`<background type="pdf" pageno="${pageNo}"/>`);
            }
        } else {
            lines.push('<background type="solid" color="#fee7c4ff" style="graph"/>');
        }
        lines.push('<layer>');

        const pageData = pagesAnnotations[pageNo] || pagesAnnotations[String(pageNo)];
        if (pageData) {
            for (const s of pageData.strokes || []) {
                if (!s.points || s.points.length < 2) continue;
                const tool = s.tool === 'highlighter' ? 'highlighter' : 'pen';
                const col = formatXoppColor(s.color || '#000000', tool === 'highlighter' ? (s.alpha ?? 0.45) : 1);
                const hasVarWidth = s.points.some((p) => Number.isFinite(p.w) && Math.abs(p.w - s.width) > 0.05);
                const widthStr = hasVarWidth
                    ? [s.width.toFixed(2), ...s.points.slice(0, -1).map((p) => (p.w || s.width).toFixed(2))].join(' ')
                    : (s.width || 1.41).toFixed(2);
                const styleAttr = s.lineStyle && s.lineStyle !== 'plain' ? ` style="${encodeXmlEntities(s.lineStyle)}"` : '';
                const coords = s.points.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
                lines.push(`<stroke tool="${tool}" ts="0" fn="" color="${col}" width="${widthStr}"${styleAttr}>${coords}</stroke>`);
            }
            for (const t of pageData.texts || []) {
                if (!t.text) continue;
                const col = formatXoppColor(t.color || '#000000', 1);
                lines.push(
                    `<text font="${encodeXmlEntities(t.font || 'Sans')}" size="${(t.size || 12).toFixed(2)}" x="${t.x.toFixed(2)}" y="${t.y.toFixed(2)}" color="${col}">${encodeXmlEntities(t.text)}</text>`
                );
            }
        }

        lines.push('</layer>');
        lines.push('</page>');
    }

    lines.push('</xournal>');
    return zlib.gzipSync(Buffer.from(lines.join('\n'), 'utf8'));
}

function hexToRgbTuple(hex) {
    const clean = (hex || '#000000').replace('#', '').slice(0, 6).padEnd(6, '0');
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0);
}

/**
 * Atomic file write (.tmp -> rename with brief retry for Windows antivirus/indexer).
 */
async function atomicWriteFile(dstPath, buffer) {
    const tmpPath = `${dstPath}.zournal-studio.tmp`;
    await fs.promises.writeFile(tmpPath, buffer);
    let lastErr = null;
    for (let attempt = 0; attempt < 6; attempt++) {
        try {
            await fs.promises.rename(tmpPath, dstPath);
            return;
        } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 30 * (attempt + 1)));
        }
    }
    try {
        await fs.promises.unlink(tmpPath);
    } catch {
        // ignore cleanup error
    }
    throw lastErr;
}

/**
 * Export clean white-background PDF with vector annotations via pdf-lib.
 * Adaptive black (#000000) always exports as crisp black; highlighters use Multiply blend.
 */
async function buildAnnotatedPdfBuffer({ sourcePdfBytes, pagesAnnotations }) {
    const pdfDoc = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
    const pdfPages = pdfDoc.getPages();

    for (let i = 0; i < pdfPages.length; i++) {
        const pageNo = i + 1;
        const pageData = pagesAnnotations[pageNo] || pagesAnnotations[String(pageNo)];
        if (!pageData) continue;

        const pdfPage = pdfPages[i];
        const { height: pageHeight } = pdfPage.getSize();

        for (const s of pageData.strokes || []) {
            const pts = s.points || [];
            if (pts.length < 2) continue;

            const isHl = s.tool === 'highlighter';
            const color = hexToRgbTuple(s.color || '#000000');
            const opacity = isHl ? Math.min(0.45, s.alpha ?? 0.35) : 1.0;
            const blendMode = isHl ? BlendMode.Multiply : BlendMode.Normal;

            const dashArray =
                s.lineStyle === 'dash' ? [6, 4] :
                s.lineStyle === 'dot' ? [1.5, 4] :
                s.lineStyle === 'dashdot' ? [6, 3, 1.5, 3] :
                undefined;

            const hasVarWidth = !isHl && !dashArray && pts.some((p) => Number.isFinite(p.w) && Math.abs(p.w - s.width) > 0.08);
            if (hasVarWidth) {
                for (let j = 0; j < pts.length - 1; j++) {
                    const p0 = pts[j];
                    const p1 = pts[j + 1];
                    const thickness = Math.max(0.3, ((p0.w || s.width) + (p1.w || s.width)) * 0.5);
                    pdfPage.drawLine({
                        start: { x: p0.x, y: pageHeight - p0.y },
                        end: { x: p1.x, y: pageHeight - p1.y },
                        thickness,
                        color,
                        opacity,
                        blendMode,
                        lineCap: LineCapStyle.Round,
                    });
                }
            } else {
                const svgParts = [`M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`];
                for (let j = 1; j < pts.length; j++) {
                    svgParts.push(`L ${pts[j].x.toFixed(2)} ${pts[j].y.toFixed(2)}`);
                }
                pdfPage.drawSvgPath(svgParts.join(' '), {
                    x: 0,
                    y: pageHeight,
                    borderColor: color,
                    borderWidth: Math.max(0.3, s.width || 1.41),
                    borderOpacity: opacity,
                    borderLineCap: isHl ? LineCapStyle.Butt : LineCapStyle.Round,
                    borderDashArray: dashArray,
                    blendMode,
                });
            }
        }

        for (const t of pageData.texts || []) {
            if (!t.text) continue;
            const size = t.size || 12;
            pdfPage.drawText(t.text, {
                x: t.x,
                y: pageHeight - t.y - size,
                size,
                color: hexToRgbTuple(t.color || '#000000'),
            });
        }
    }

    return Buffer.from(await pdfDoc.save());
}

/**
 * Latest-wins coalesced per-document background sync queue.
 * Creates BOTH <doc>.xopp AND <doc>_annotated.pdf on 1st stroke and updates both on every stroke.
 */
class CoalescedPdfSyncQueue {
    constructor() {
        this._pending = null;
        this._running = false;
        this._idleResolvers = [];
    }

    enqueue(job) {
        this._pending = job;
        if (!this._running) {
            this._drain();
        }
    }

    async flush() {
        if (!this._running && !this._pending) return;
        await new Promise((resolve) => this._idleResolvers.push(resolve));
    }

    async _drain() {
        this._running = true;
        while (this._pending) {
            const job = this._pending;
            this._pending = null;
            try {
                if (job.xoppTarget) {
                    const xoppBuf = buildXoppBuffer({
                        pdfPath: job.pdfLoadPath,
                        pageDimensions: job.pageDimensions,
                        pagesAnnotations: job.pagesAnnotations,
                    });
                    await atomicWriteFile(job.xoppTarget, xoppBuf);
                }
                if (job.annotatedPdfTarget && job.sourcePdfBytes) {
                    const pdfBuf = await buildAnnotatedPdfBuffer({
                        sourcePdfBytes: job.sourcePdfBytes,
                        pagesAnnotations: job.pagesAnnotations,
                    });
                    await atomicWriteFile(job.annotatedPdfTarget, pdfBuf);
                }
                if (job.onResult) job.onResult({ ok: true });
            } catch (err) {
                if (job.onResult) job.onResult({ ok: false, error: err && err.message ? err.message : String(err) });
            }
        }
        this._running = false;
        const resolvers = this._idleResolvers.splice(0);
        for (const r of resolvers) r();
    }
}

module.exports = {
    canonicalizePathKey,
    resolveOpenTarget,
    parseXoppAnnotations,
    buildXoppBuffer,
    buildAnnotatedPdfBuffer,
    atomicWriteFile,
    CoalescedPdfSyncQueue,
};
