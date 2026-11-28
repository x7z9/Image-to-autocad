import type { CadModel, Entity } from './types';

export type Pt = [number, number];

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (!l2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > p[1]) !== (yj > p[1])) && (p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

export function entityPoints(e: Entity, steps = 32): Pt[] {
  const d = e.data as any;
  switch (e.type) {
    case 'LINE': return [d.start, d.end];
    case 'POINT': return [d.point];
    case 'CIRCLE': return Array.from({ length: steps }, (_, i) => [d.center[0] + d.radius * Math.cos(i / steps * Math.PI * 2), d.center[1] + d.radius * Math.sin(i / steps * Math.PI * 2)]);
    case 'ARC': {
      const a = d.startAngle * Math.PI / 180, b = d.endAngle * Math.PI / 180;
      return Array.from({ length: steps }, (_, i) => { const t = a + (b - a) * i / (steps - 1); return [d.center[0] + d.radius * Math.cos(t), d.center[1] + d.radius * Math.sin(t)]; });
    }
    case 'ELLIPSE': {
      const angle = Math.atan2(d.majorEnd[1] - d.center[1], d.majorEnd[0] - d.center[0]);
      const a = dist(d.center, d.majorEnd), b = a * d.ratio;
      return Array.from({ length: steps }, (_, i) => { const t = i / steps * Math.PI * 2; const u = a * Math.cos(t), v = b * Math.sin(t); return [d.center[0] + u * Math.cos(angle) - v * Math.sin(angle), d.center[1] + u * Math.sin(angle) + v * Math.cos(angle)]; });
    }
    case 'LWPOLYLINE': return d.vertices || [];
    case 'SPLINE': return d.controlPoints || [];
    case 'HATCH': return (d.loops || []).flat();
    default: return [];
  }
}

export function entityDistance(e: Entity, p: Pt): number {
  const pts = entityPoints(e, 48);
  if (!pts.length) return Infinity;
  if (e.type === 'HATCH') {
    const loops = (e.data as any).loops as Pt[][];
    if (loops.length && pointInPolygon(p, loops[0])) return 0;
    return Math.min(...loops.flatMap(loop => loop.map((v, i) => distanceToSegment(p, v, loop[(i + 1) % loop.length]))));
  }
  const closed = Boolean((e.data as any).closed) && e.type !== 'SPLINE';
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, distanceToSegment(p, pts[i], pts[i + 1]));
  if (closed && pts.length > 2) best = Math.min(best, distanceToSegment(p, pts[pts.length - 1], pts[0]));
  if (e.type === 'POINT') best = dist(p, pts[0]);
  return best;
}

export function modelBounds(model: CadModel) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const e of model.entities) for (const p of entityPoints(e, 8)) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: model.image.width, maxY: model.image.height };
  return { minX, minY, maxX, maxY };
}

export function transformPoint(p: Pt, model: CadModel): Pt {
  const t = model.transform, w = model.image.width, h = model.image.height;
  let x = p[0], y = p[1];
  if (t.mirrorX) x = w - x;
  if (t.mirrorY) y = h - y;
  if (t.yUp) y = h - y;
  const ox = t.origin === 'center' ? w / 2 : t.origin === 'picked' ? t.originPoint[0] : 0;
  const oy = t.origin === 'center' ? h / 2 : t.origin === 'picked' ? t.originPoint[1] : (t.yUp ? h : 0);
  x = (x - ox) * t.scaleX; y = (y - oy) * t.scaleY;
  const a = t.rotationDeg * Math.PI / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

export function formatCoord(p: Pt, model: CadModel) {
  const q = transformPoint(p, model);
  const unit = model.transform.calibrated ? model.transform.unit : 'px';
  return `${q[0].toFixed(2)}, ${q[1].toFixed(2)} ${unit}`;
}

export function clipPolygon(poly: Pt[], axis: 'x' | 'y', value: number, keepGreater: boolean): Pt[] {
  const out: Pt[] = [];
  const idx = axis === 'x' ? 0 : 1;
  const inside = (p: Pt) => keepGreater ? p[idx] >= value : p[idx] <= value;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (value - a[idx]) / (b[idx] - a[idx]);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

export function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a / 2);
}
