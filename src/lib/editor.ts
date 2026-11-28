import type { CadModel, Entity } from './types';
import { clipPolygon, dist, entityPoints, polygonArea } from './geom';

export const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function uid(prefix = 'e') { return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`; }

export function moveEntities(model: CadModel, ids: string[], dx: number, dy: number): CadModel {
  const next = clone(model);
  for (const e of next.entities) {
    if (!ids.includes(e.id)) continue;
    const d = e.data as any;
    const shift = (p: [number, number]) => [p[0] + dx, p[1] + dy] as [number, number];
    if (e.type === 'LINE') { d.start = shift(d.start); d.end = shift(d.end); }
    else if (e.type === 'POINT') d.point = shift(d.point);
    else if (e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE') { d.center = shift(d.center); if (d.majorEnd) d.majorEnd = shift(d.majorEnd); }
    else if (e.type === 'LWPOLYLINE' || e.type === 'SPLINE') {
      const key = e.type === 'SPLINE' ? 'controlPoints' : 'vertices';
      d[key] = d[key].map(shift);
    } else if (e.type === 'HATCH') d.loops = d.loops.map((loop: [number, number][]) => loop.map(shift));
  }
  return next;
}

export function deleteEntities(model: CadModel, ids: string[]): CadModel {
  const next = clone(model);
  next.entities = next.entities.filter(e => !ids.includes(e.id));
  return next;
}

export function duplicateEntities(model: CadModel, ids: string[]): CadModel {
  const next = clone(model);
  const copies = next.entities.filter(e => ids.includes(e.id)).map(e => ({ ...e, id: uid('dup'), source: `${e.source} (duplicate)` }));
  for (const c of copies) {
    const d = c.data as any;
    const shift = (p: [number, number]) => [p[0] + 12, p[1] + 12] as [number, number];
    if (c.type === 'LINE') { d.start = shift(d.start); d.end = shift(d.end); }
    else if (c.type === 'POINT') d.point = shift(d.point);
    else if (['CIRCLE', 'ARC', 'ELLIPSE'].includes(c.type)) { d.center = shift(d.center); if (d.majorEnd) d.majorEnd = shift(d.majorEnd); }
    else if (c.type === 'LWPOLYLINE' || c.type === 'SPLINE') d[c.type === 'SPLINE' ? 'controlPoints' : 'vertices'] = d[c.type === 'SPLINE' ? 'controlPoints' : 'vertices'].map(shift);
    else if (c.type === 'HATCH') d.loops = d.loops.map((l: [number, number][]) => l.map(shift));
  }
  next.entities.push(...copies);
  return next;
}

export function updateEntity(model: CadModel, id: string, patch: Partial<Entity>): CadModel {
  const next = clone(model);
  const idx = next.entities.findIndex(e => e.id === id);
  if (idx >= 0) next.entities[idx] = { ...next.entities[idx], ...patch };
  return next;
}

export function moveVertex(model: CadModel, id: string, vertexIndex: number, point: [number, number]): CadModel {
  const next = clone(model);
  const e = next.entities.find(x => x.id === id);
  if (!e) return next;
  const d = e.data as any;
  if (e.type === 'LWPOLYLINE') d.vertices[vertexIndex] = point;
  else if (e.type === 'SPLINE') d.controlPoints[vertexIndex] = point;
  else if (e.type === 'HATCH') {
    const loop = d.loops[Math.floor(vertexIndex / 1000)] || d.loops[0];
    loop[vertexIndex % loop.length] = point;
  }
  return next;
}

export function rotateEntities(model: CadModel, ids: string[], degrees: number): CadModel {
  const next = clone(model);
  const a = degrees * Math.PI / 180;
  const all = next.entities.filter(e => ids.includes(e.id)).flatMap(e => entityPoints(e, 8));
  if (!all.length) return next;
  const cx = all.reduce((s, p) => s + p[0], 0) / all.length;
  const cy = all.reduce((s, p) => s + p[1], 0) / all.length;
  const rot = (p: [number, number]): [number, number] => {
    const dx = p[0] - cx, dy = p[1] - cy;
    return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  for (const e of next.entities) {
    if (!ids.includes(e.id)) continue;
    const d = e.data as any;
    if (e.type === 'LINE') { d.start = rot(d.start); d.end = rot(d.end); }
    else if (e.type === 'POINT') d.point = rot(d.point);
    else if (e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE') { d.center = rot(d.center); if (d.majorEnd) d.majorEnd = rot(d.majorEnd); if (d.majorEnd) d.startParam = (d.startParam || 0) + a; }
    else if (e.type === 'LWPOLYLINE' || e.type === 'SPLINE') d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'] = d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'].map(rot);
    else if (e.type === 'HATCH') d.loops = d.loops.map((l: [number, number][]) => l.map(rot));
  }
  return next;
}

export function mirrorEntities(model: CadModel, ids: string[], axis: 'x' | 'y'): CadModel {
  const next = clone(model);
  const all = next.entities.filter(e => ids.includes(e.id)).flatMap(e => entityPoints(e, 8));
  if (!all.length) return next;
  const cx = all.reduce((s, p) => s + p[0], 0) / all.length;
  const cy = all.reduce((s, p) => s + p[1], 0) / all.length;
  const flip = (p: [number, number]): [number, number] => axis === 'x' ? [2 * cx - p[0], p[1]] : [p[0], 2 * cy - p[1]];
  for (const e of next.entities) {
    if (!ids.includes(e.id)) continue;
    const d = e.data as any;
    if (e.type === 'LINE') { d.start = flip(d.start); d.end = flip(d.end); }
    else if (e.type === 'POINT') d.point = flip(d.point);
    else if (['CIRCLE', 'ARC', 'ELLIPSE'].includes(e.type)) { d.center = flip(d.center); if (d.majorEnd) d.majorEnd = flip(d.majorEnd); }
    else if (e.type === 'LWPOLYLINE' || e.type === 'SPLINE') d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'] = d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'].map(flip);
    else if (e.type === 'HATCH') d.loops = d.loops.map((l: [number, number][]) => l.map(flip));
  }
  return next;
}

export function scaleEntities(model: CadModel, ids: string[], factor: number): CadModel {
  const next = clone(model);
  const all = next.entities.filter(e => ids.includes(e.id)).flatMap(e => entityPoints(e, 8));
  if (!all.length || factor <= 0) return next;
  const cx = all.reduce((s, p) => s + p[0], 0) / all.length;
  const cy = all.reduce((s, p) => s + p[1], 0) / all.length;
  const sc = (p: [number, number]): [number, number] => [cx + (p[0] - cx) * factor, cy + (p[1] - cy) * factor];
  for (const e of next.entities) {
    if (!ids.includes(e.id)) continue;
    const d = e.data as any;
    if (e.type === 'LINE') { d.start = sc(d.start); d.end = sc(d.end); }
    else if (e.type === 'POINT') d.point = sc(d.point);
    else if (['CIRCLE', 'ARC', 'ELLIPSE'].includes(e.type)) { d.center = sc(d.center); if (d.majorEnd) d.majorEnd = sc(d.majorEnd); if (d.radius) d.radius *= factor; }
    else if (e.type === 'LWPOLYLINE' || e.type === 'SPLINE') d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'] = d[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'].map(sc);
    else if (e.type === 'HATCH') d.loops = d.loops.map((l: [number, number][]) => l.map(sc));
  }
  return next;
}

export function mergeCollinear(model: CadModel, id: string): CadModel {
  const next = clone(model);
  const e = next.entities.find(x => x.id === id);
  if (!e || e.type !== 'LWPOLYLINE') return next;
  const d = e.data as any;
  const pts: [number, number][] = d.vertices;
  const keep: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep.length < 2) { keep.push(pts[i]); continue; }
    const a = keep[keep.length - 2], b = keep[keep.length - 1], c = pts[i];
    const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const n1 = Math.hypot(...v1), n2 = Math.hypot(...v2);
    const cross = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]) / (n1 * n2 || 1);
    if (cross < 0.01) keep[keep.length - 1] = c; else keep.push(c);
  }
  d.vertices = keep;
  e.pointCount = keep.length;
  e.fitMethod += ' + collinear-merge';
  return next;
}

export function splitPolyline(model: CadModel, id: string): CadModel {
  const next = clone(model);
  const e = next.entities.find(x => x.id === id);
  if (!e || e.type !== 'LWPOLYLINE') return next;
  const d = e.data as any;
  const pts: [number, number][] = d.vertices;
  if (pts.length < 4) return next;
  const mid = Math.floor(pts.length / 2);
  const a = clone(e); a.id = uid('split'); a.data = { ...d, vertices: pts.slice(0, mid + 1), closed: false }; a.source = `${e.source} part A`;
  e.data = { ...d, vertices: pts.slice(mid), closed: false };
  e.source = `${e.source} part B`;
  next.entities.push(a);
  return next;
}

export function joinPolylines(model: CadModel, ids: string[], tolerance = 6): CadModel {
  const next = clone(model);
  const [a, b] = ids.map(id => next.entities.find(e => e.id === id)).filter(Boolean) as Entity[];
  if (!a || !b || a.type !== 'LWPOLYLINE' || b.type !== 'LWPOLYLINE') return next;
  const av = (a.data as any).vertices as [number, number][], bv = (b.data as any).vertices as [number, number][];
  let joined: [number, number][] | null = null;
  if (dist(av[av.length - 1], bv[0]) < tolerance) joined = av.concat(bv);
  else if (dist(av[av.length - 1], bv[bv.length - 1]) < tolerance) joined = av.concat(bv.slice().reverse());
  else if (dist(av[0], bv[0]) < tolerance) joined = av.slice().reverse().concat(bv);
  else if (dist(av[0], bv[bv.length - 1]) < tolerance) joined = av.slice().reverse().concat(bv.slice().reverse());
  if (!joined) return next;
  a.data = { ...a.data, vertices: joined, closed: false };
  a.source = `${a.source} + ${b.source}`;
  next.entities = next.entities.filter(e => e.id !== b.id);
  return next;
}

export function convertPolyline(model: CadModel, id: string): { model: CadModel; message: string } {
  const next = clone(model);
  const e = next.entities.find(x => x.id === id);
  if (!e || e.type !== 'LWPOLYLINE') return { model, message: 'Select a polyline to convert' };
  const pts = (e.data as any).vertices as [number, number][];
  if (pts.length === 2) {
    e.type = 'LINE'; e.data = { start: pts[0], end: pts[1] }; e.fitMethod = 'editor-line-conversion'; e.confidence = 0.99;
    return { model: next, message: 'Converted to LINE' };
  }
  // Algebraic circle fit with measured residual; only accept a valid compact fit.
  const n = pts.length;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  for (const [x, y] of pts) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], B = [sxz, syz, sz];
  const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  if (Math.abs(det) < 1e-8) return { model, message: 'No valid LINE/CIRCLE fit — polyline preserved' };
  const solve = (col: number) => { const M = A.map((row, i) => row.map((v, j) => j === col ? B[i] : v)); const d = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]); return d / det; };
  const cx = solve(0) / 2, cy = solve(1) / 2, r = Math.sqrt(Math.max(0, cx * cx + cy * cy - solve(2)));
  const rms = Math.sqrt(pts.reduce((s, p) => s + (Math.hypot(p[0] - cx, p[1] - cy) - r) ** 2, 0) / n);
  if (!Number.isFinite(r) || r < 2 || rms > Math.max(1.2, e.tolerance * 1.5)) return { model, message: `Circle fit rejected (RMS ${rms.toFixed(2)}px) — polyline preserved` };
  e.type = 'CIRCLE'; e.data = { center: [Number(cx.toFixed(2)), Number(cy.toFixed(2))], radius: Number(r.toFixed(2)) };
  e.confidence = Number(Math.max(0.5, 1 - rms / (e.tolerance * 2)).toFixed(3)); e.residual = Number(rms.toFixed(3)); e.fitMethod = 'editor-least-squares-circle';
  return { model: next, message: `Converted to CIRCLE (RMS ${rms.toFixed(2)}px)` };
}

export function splitRegion(model: CadModel, regionId: number | string): CadModel {
  const next = clone(model);
  const region = next.regions.find(r => String(r.id) === String(regionId));
  const hatch = next.entities.find(e => e.type === 'HATCH' && String((e.data as any).source || '').includes(String(regionId)) || e.id === `hatch-${regionId}`);
  if (!region || !hatch) return next;
  const loops = (hatch.data as any).loops as [number, number][][];
  const pts = loops[0];
  const xs = pts.map(p => p[0]);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const left = clipPolygon(pts, 'x', mid, false), right = clipPolygon(pts, 'x', mid, true);
  if (left.length < 3 || right.length < 3) return next;
  hatch.data = { ...hatch.data, loops: [left] };
  const copy = clone(hatch);
  copy.id = uid('hatch'); copy.data = { ...hatch.data, loops: [right] }; copy.source = `${hatch.source} split`;
  next.entities.push(copy);
  next.regions.push({ ...region, id: `${region.id}-s${Math.random().toString(36).slice(2, 5)}`, area: polygonArea(right) });
  return next;
}
