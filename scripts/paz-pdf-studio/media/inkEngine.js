// Reverse-integrated Zournal ink engine: mass-spring stabilizer with cusp detection,
// pressure-tapered strokes, partial & stroke-delete eraser, highlighter, laser pointer, shapes, text.

import { adaptInkColor } from './themes.js';

export class MassSpringStabilizer {
    constructor({ mass = 4.0, drag = 0.42, deadzone = 1.1 } = {}) {
        this.mass = mass;
        this.drag = drag;
        this.deadzone = deadzone;
        this.reset();
    }

    reset() {
        this.initialized = false;
        this.x = 0;
        this.y = 0;
        this.vx = 0;
        this.vy = 0;
        this.lastRawX = 0;
        this.lastRawY = 0;
        this.lastDirX = 0;
        this.lastDirY = 0;
        this.hasDir = false;
    }

    start(x, y) {
        this.initialized = true;
        this.x = this.lastRawX = x;
        this.y = this.lastRawY = y;
        this.vx = 0;
        this.vy = 0;
        this.hasDir = false;
        return { x, y };
    }

    step(rawX, rawY) {
        if (!this.initialized) return this.start(rawX, rawY);

        const moveDx = rawX - this.lastRawX;
        const moveDy = rawY - this.lastRawY;
        const moveLen = Math.hypot(moveDx, moveDy);

        // Cusp detection: sharp direction reversal snaps mass closer to raw tip
        if (moveLen > 0.6) {
            const nx = moveDx / moveLen;
            const ny = moveDy / moveLen;
            if (this.hasDir) {
                const dot = nx * this.lastDirX + ny * this.lastDirY;
                if (dot < -0.25) {
                    this.vx *= 0.2;
                    this.vy *= 0.2;
                    this.x = this.x * 0.4 + rawX * 0.6;
                    this.y = this.y * 0.4 + rawY * 0.6;
                }
            }
            this.lastDirX = nx;
            this.lastDirY = ny;
            this.hasDir = true;
            this.lastRawX = rawX;
            this.lastRawY = rawY;
        }

        const dx = rawX - this.x;
        const dy = rawY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < this.deadzone) {
            return null;
        }

        const ax = dx / this.mass;
        const ay = dy / this.mass;
        this.vx = (this.vx + ax) * (1 - this.drag);
        this.vy = (this.vy + ay) * (1 - this.drag);
        this.x += this.vx;
        this.y += this.vy;
        return { x: this.x, y: this.y };
    }

    finish(rawX, rawY) {
        if (!this.initialized) return [];
        const tail = [];
        for (let i = 0; i < 4; i++) {
            this.x += (rawX - this.x) * 0.5;
            this.y += (rawY - this.y) * 0.5;
            tail.push({ x: this.x, y: this.y });
        }
        tail.push({ x: rawX, y: rawY });
        this.reset();
        return tail;
    }
}

export function pointToSegmentDist(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

export function strokeHitTest(stroke, px, py, radius) {
    const pts = stroke.points || [];
    for (let i = 0; i < pts.length - 1; i++) {
        const halfW = ((pts[i].w || stroke.width || 1.4) * 0.5) + radius;
        if (pointToSegmentDist(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= halfW) {
            return true;
        }
    }
    return false;
}

/**
 * Partial eraser: splits a stroke into surviving sub-strokes outside the eraser circle.
 */
export function eraseStrokePartially(stroke, px, py, radius) {
    const pts = stroke.points || [];
    if (pts.length < 2) return [];
    const hitR = radius + (stroke.width || 1.4) * 0.4;
    const segments = [];
    let current = [];

    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const hit = Math.hypot(p.x - px, p.y - py) <= hitR;
        if (hit) {
            if (current.length >= 2) {
                segments.push({
                    ...stroke,
                    id: `${stroke.id}-p${segments.length}-${Math.random().toString(36).slice(2, 6)}`,
                    points: current,
                });
            }
            current = [];
        } else {
            current.push(p);
        }
    }
    if (current.length >= 2) {
        segments.push({
            ...stroke,
            id: `${stroke.id}-p${segments.length}-${Math.random().toString(36).slice(2, 6)}`,
            points: current,
        });
    }
    return segments;
}

export function buildShapePoints(shapeType, x0, y0, x1, y1, width, shiftKey) {
    let ex = x1;
    let ey = y1;
    if (shiftKey && shapeType === 'line') {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
        const len = Math.hypot(dx, dy);
        ex = x0 + Math.cos(angle) * len;
        ey = y0 + Math.sin(angle) * len;
    }

    if (shapeType === 'line') {
        return [{ x: x0, y: y0, w: width }, { x: ex, y: ey, w: width }];
    }
    if (shapeType === 'rect') {
        return [
            { x: x0, y: y0, w: width },
            { x: ex, y: y0, w: width },
            { x: ex, y: ey, w: width },
            { x: x0, y: ey, w: width },
            { x: x0, y: y0, w: width },
        ];
    }
    if (shapeType === 'ellipse') {
        const cx = (x0 + ex) * 0.5;
        const cy = (y0 + ey) * 0.5;
        const rx = Math.abs(ex - x0) * 0.5;
        const ry = Math.abs(ey - y0) * 0.5;
        const pts = [];
        const steps = 48;
        for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, w: width });
        }
        return pts;
    }
    if (shapeType === 'arrow') {
        const angle = Math.atan2(ey - y0, ex - x0);
        const head = Math.max(8, Math.min(22, Math.hypot(ex - x0, ey - y0) * 0.25));
        const a1 = angle + Math.PI * 0.82;
        const a2 = angle - Math.PI * 0.82;
        return [
            { x: x0, y: y0, w: width },
            { x: ex, y: ey, w: width },
            { x: ex + Math.cos(a1) * head, y: ey + Math.sin(a1) * head, w: width },
            { x: ex, y: ey, w: width },
            { x: ex + Math.cos(a2) * head, y: ey + Math.sin(a2) * head, w: width },
        ];
    }
    return [{ x: x0, y: y0, w: width }, { x: ex, y: ey, w: width }];
}

/**
 * Draw all strokes & text annotations for a page onto an ink overlay canvas.
 */
export function renderPageInk(ctx, scale, pageData, theme, activeStroke = null, laserTrails = []) {
    ctx.save();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.scale(scale, scale);

    const strokes = [...((pageData && pageData.strokes) || [])];
    if (activeStroke) strokes.push(activeStroke);

    for (const s of strokes) {
        drawSingleStroke(ctx, s, theme);
    }

    for (const t of (pageData && pageData.texts) || []) {
        if (!t.text) continue;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = adaptInkColor(t.color || '#000000', theme);
        ctx.font = `${t.size || 12}px ${t.font || 'sans-serif'}`;
        ctx.textBaseline = 'top';
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
    }

    // Laser pointer fading trails
    const now = performance.now();
    for (const trail of laserTrails) {
        const age = now - trail.createdAt;
        const alpha = Math.max(0, 1 - age / 600);
        if (alpha <= 0 || trail.points.length < 2) continue;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = `rgba(255, 48, 48, ${alpha.toFixed(3)})`;
        ctx.shadowColor = `rgba(255, 64, 64, ${(alpha * 0.8).toFixed(3)})`;
        ctx.shadowBlur = 8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = trail.width || 3.0;
        ctx.beginPath();
        ctx.moveTo(trail.points[0].x, trail.points[0].y);
        for (let i = 1; i < trail.points.length; i++) {
            ctx.lineTo(trail.points[i].x, trail.points[i].y);
        }
        ctx.stroke();
        ctx.restore();
    }

    ctx.restore();
}

function drawSingleStroke(ctx, s, theme) {
    const pts = s.points || [];
    if (pts.length < 2) return;

    const isHl = s.tool === 'highlighter';
    const displayColor = adaptInkColor(s.color || '#000000', theme);

    ctx.save();
    if (isHl) {
        ctx.globalCompositeOperation = theme && theme.enabled && theme.isDark ? 'screen' : 'multiply';
        ctx.globalAlpha = theme && theme.enabled && theme.isDark
            ? Math.min(0.42, s.alpha ?? 0.36)
            : (s.alpha ?? 0.38);
        ctx.lineCap = 'butt';
    } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1.0;
        ctx.lineCap = 'round';
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = displayColor;

    if (s.lineStyle === 'dash') ctx.setLineDash([6, 4]);
    else if (s.lineStyle === 'dot') ctx.setLineDash([1.5, 4]);
    else if (s.lineStyle === 'dashdot') ctx.setLineDash([6, 3, 1.5, 3]);
    else ctx.setLineDash([]);

    const hasVarWidth = !isHl && (!s.lineStyle || s.lineStyle === 'plain') &&
        pts.some((p) => Number.isFinite(p.w) && Math.abs(p.w - (s.width || 1.4)) > 0.06);

    if (hasVarWidth) {
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const midX = (p0.x + p1.x) * 0.5;
            const midY = (p0.y + p1.y) * 0.5;
            const prevMidX = i === 0 ? p0.x : (pts[i - 1].x + p0.x) * 0.5;
            const prevMidY = i === 0 ? p0.y : (pts[i - 1].y + p0.y) * 0.5;
            ctx.lineWidth = Math.max(0.35, ((p0.w || s.width) + (p1.w || s.width)) * 0.5);
            ctx.beginPath();
            ctx.moveTo(prevMidX, prevMidY);
            ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
            ctx.stroke();
        }
    } else {
        ctx.lineWidth = Math.max(0.4, s.width || 1.41);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) * 0.5;
            const my = (pts[i].y + pts[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
    }

    ctx.restore();
}
