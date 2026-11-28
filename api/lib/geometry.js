import { rdp, polygonArea, selfIntersections } from './contours.js';
import { clamp, round } from './util.js';

export function pathLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

export function fitLine(pts) {
  const n = pts.length;
  if (n < 2) return null;
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= n; cy /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  let maxDev = 0, sumSq = 0;
  for (const p of pts) {
    const dx = p[0] - cx, dy = p[1] - cy;
    const dev = Math.abs(-uy * dx + ux * dy);
    maxDev = Math.max(maxDev, dev); sumSq += dev * dev;
  }
  const rms = Math.sqrt(sumSq / n);
  const along = pts.map(p => (p[0] - cx) * ux + (p[1] - cy) * uy);
  const t0 = Math.min(...along), t1 = Math.max(...along);
  return {
    start: [round(cx + t0 * ux), round(cy + t0 * uy)],
    end: [round(cx + t1 * ux), round(cy + t1 * uy)],
    rms: round(rms), maxDev: round(maxDev)
  };
}

export function fitCircle(pts) {
  const n = pts.length;
  if (n < 6) return null;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  for (const [x, y] of pts) {
    const z = x * x + y * y;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
  }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
  const B = [sxz, syz, sz];
  const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  if (Math.abs(det) < 1e-9) return null;
  const solve = (col) => {
    const M = A.map((row, i) => row.map((v, j) => j === col ? B[i] : v));
    const d = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    return d / det;
  };
  const D = solve(0) / 2, E = solve(1) / 2, F = solve(2);
  const cx = D, cy = E;
  const r2 = D * D + E * E + F;
  if (!(r2 > 0) || !Number.isFinite(r2)) return null;
  const r = Math.sqrt(r2);
  let sumSq = 0, maxDev = 0;
  const angles = [];
  for (const [x, y] of pts) {
    const d = Math.hypot(x - cx, y - cy);
    sumSq += (d - r) ** 2;
    maxDev = Math.max(maxDev, Math.abs(d - r));
    angles.push((Math.atan2(y - cy, x - cx) * 180 / Math.PI + 360) % 360);
  }
  const sectors = new Set(angles.map(a => Math.floor(a / 15)));
  return { center: [round(cx), round(cy)], radius: round(r), rms: round(Math.sqrt(sumSq / n)), maxDev: round(maxDev), coverage: sectors.size / 24, angles };
}

export function fitEllipse(pts) {
  if (pts.length < 12) return null;
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  let maxR = 1e-6, minR = 1e-6;
  for (const p of pts) {
    const dx = p[0] - cx, dy = p[1] - cy;
    const u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
    maxR = Math.max(maxR, Math.abs(u)); minR = Math.max(minR, Math.abs(v));
  }
  let a = maxR * 1.25, b = Math.max(1, minR * 1.25);
  const residual = (params) => {
    const [x0, y0, aa, bb, th] = params;
    const c = Math.cos(th), s = Math.sin(th);
    let sum = 0;
    for (const [x, y] of pts) {
      const dx = x - x0, dy = y - y0;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      const f = Math.hypot(u / Math.max(1e-6, aa), v / Math.max(1e-6, bb)) - 1;
      sum += f * f;
    }
    return sum / pts.length;
  };
  let params = [cx, cy, a, b, theta], lr = 0.05;
  for (let iter = 0; iter < 80; iter++) {
    const f0 = residual(params);
    const grad = params.map((v, i) => {
      const eps = 1e-3 * Math.max(1, Math.abs(v));
      const p1 = params.slice(); p1[i] = v + eps;
      return (residual(p1) - f0) / eps;
    });
    const next = params.map((v, i) => v - lr * grad[i]);
    next[2] = Math.max(1, next[2]); next[3] = Math.max(1, next[3]);
    const f1 = residual(next);
    if (f1 < f0) { params = next; lr = Math.min(0.2, lr * 1.1); }
    else lr *= 0.5;
  }
  const [x0, y0, aa, bb, th] = params;
  const rms = Math.sqrt(residual(params));
  if (!Number.isFinite(rms) || rms > 0.25 || bb / aa < 0.15) return null;
  return {
    center: [round(x0), round(y0)],
    majorEnd: [round(x0 + aa * Math.cos(th)), round(y0 + aa * Math.sin(th))],
    ratio: round(bb / aa),
    startParam: 0, endParam: Math.PI * 2,
    rms: round(rms * Math.max(aa, bb)), maxDev: round(rms * Math.max(aa, bb) * 2)
  };
}

export function splineFromPoints(points, closed = false) {
  const pts = rdp(points, 1.5);
  if (pts.length < 4) return null;
  const cps = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    cps.push([round(p1[0]), round(p1[1])]);
    cps.push([round(p1[0] + (p2[0] - p0[0]) / 6), round(p1[1] + (p2[1] - p0[1]) / 6)]);
    cps.push([round(p2[0] - (p3[0] - p1[0]) / 6), round(p2[1] - (p3[1] - p1[1]) / 6)]);
  }
  cps.push([round(pts[n - 1][0]), round(pts[n - 1][1])]);
  let sum = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 1; i < cps.length; i++) {
      const a = cps[i - 1], b = cps[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy || 1;
      const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
      best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
    }
    sum += best * best;
  }
  return { controlPoints: cps, degree: 3, closed, rms: round(Math.sqrt(sum / pts.length)), maxDev: round(Math.sqrt(sum / pts.length) * 2) };
}

export function confidenceFromResidual(rms, tolerance, coverage = 1) {
  const ratio = rms / Math.max(0.35, tolerance);
  return round(clamp((1 - ratio * 0.55) * clamp(coverage, 0.2, 1), 0.08, 0.99), 3);
}

export function simplifyClosed(points, tolerance) {
  const pts = rdp(points.concat([points[0]]), tolerance).slice(0, -1);
  return pts.length >= 3 ? pts : points;
}

export function polygonReport(pts) {
  return { area: round(Math.abs(polygonArea(pts)), 2), selfIntersections: selfIntersections(pts) };
}
