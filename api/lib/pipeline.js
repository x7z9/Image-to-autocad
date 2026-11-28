import sharp from 'sharp';
import { decodeUpload } from './validate-upload.js';
import { otsuThreshold, adaptiveThreshold, edgeMagnitude } from './threshold.js';
import { open, close, removeSpeckles, fillHoles, connectedComponents } from './morph.js';
import { zhangSuen, traceSkeletonPaths, prunePaths, bridgeGaps } from './skeleton.js';
import { traceContours, rdp, polygonArea, selfIntersections } from './contours.js';
import { quantizePixels, segmentRegions, regionMask } from './color.js';
import { fitLine, fitCircle, fitEllipse, splineFromPoints, confidenceFromResidual, simplifyClosed, pathLength } from './geometry.js';
import { createModel, finalizeTransform, validateModel, LAYERS } from './model.js';
import { clamp, round } from './util.js';

export const STAGES = ['decode', 'preprocess', 'trace', 'fit', 'validate'];

export function defaultSettings(mode = 'centerline') {
  const base = {
    polarity: 'auto', grayscale: true, invert: false, brightness: 0, contrast: 1, gamma: 1,
    denoise: 0, thresholdMode: 'otsu', threshold: 128, adaptiveBlock: 31, adaptiveC: 6,
    morphOpen: 0, morphClose: 0, fillHoles: false, speckle: 3, edge: false,
    crop: null, rotateDeg: 0, deskew: false, background: '#ffffff', transparency: 'white',
    simplify: 1.4, minBranch: 4, gapTolerance: 0, snapTolerance: 0,
    keepBranches: true, detectCircles: true, detectEllipses: true, fitSplines: true,
    mergeCollinear: true, closeGaps: false, minArea: 40, maxColors: 10, colorTolerance: 14,
    boundaryOnly: false, showBoundaries: true,
  };
  if (mode === 'boundary') Object.assign(base, { thresholdMode: 'otsu', morphClose: 1, speckle: 4 });
  if (mode === 'color') Object.assign(base, { thresholdMode: 'none', grayscale: false, maxColors: 10, colorTolerance: 14, speckle: 1 });
  if (mode === 'mixed') Object.assign(base, { thresholdMode: 'otsu', grayscale: false });
  return base;
}

export const PRESETS = {
  lineArt: { label: 'Line art / technical', mode: 'centerline', settings: { thresholdMode: 'otsu', speckle: 3, simplify: 1.2, detectCircles: true, detectEllipses: true, fitSplines: true } },
  sketch: { label: 'Hand sketch', mode: 'centerline', settings: { thresholdMode: 'adaptive', adaptiveBlock: 41, simplify: 2.2, gapTolerance: 6, fitSplines: true, speckle: 5 } },
  logo: { label: 'Logo / silhouette', mode: 'boundary', settings: { thresholdMode: 'otsu', morphClose: 1, simplify: 1.0, speckle: 6, boundaryOnly: true } },
  color: { label: 'Colour image', mode: 'color', settings: { thresholdMode: 'none', maxColors: 10, colorTolerance: 14, minArea: 60, showBoundaries: true } },
  scan: { label: 'Scanned plan', mode: 'centerline', settings: { thresholdMode: 'adaptive', adaptiveBlock: 51, denoise: 1, deskew: true, speckle: 8, simplify: 1.8 } },
};

async function preprocessImage(project, settings) {
  const decoded = await decodeUpload(Buffer.from(project.source_base64, 'base64'), project.source_mime);
  let img = sharp(decoded.buffer, { limitInputPixels: 24_000_000 });
  if (decoded.metadata?.orientation) img = img.rotate();
  if (settings.crop && settings.crop.w > 10 && settings.crop.h > 10) {
    const x = clamp(Math.round(settings.crop.x), 0, decoded.width - 2);
    const y = clamp(Math.round(settings.crop.y), 0, decoded.height - 2);
    const w = clamp(Math.round(settings.crop.w), 1, decoded.width - x);
    const h = clamp(Math.round(settings.crop.h), 1, decoded.height - y);
    img = img.extract({ left: x, top: y, width: w, height: h });
  }
  if (settings.rotateDeg) img = img.rotate(settings.rotateDeg, { background: settings.background || '#ffffff' });
  if (settings.brightness || settings.contrast !== 1) {
    const b = clamp(settings.brightness, -100, 100);
    const c = clamp(settings.contrast, 0.1, 3);
    img = img.linear(c, -128 * c + 128 + b);
  }
  if (settings.gamma && settings.gamma !== 1) img = img.gamma(clamp(settings.gamma, 0.1, 4));
  if (settings.grayscale) img = img.grayscale();
  if (settings.denoise > 0) img = img.median(clamp(Math.round(settings.denoise) | 1, 3, 9));
  if (settings.invert) img = img.negate();
  const bg = settings.transparency === 'black' ? { r: 0, g: 0, b: 0, alpha: 1 } : { r: 255, g: 255, b: 255, alpha: 1 };
  img = img.flatten({ background: bg });
  const raw = await img.toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = raw.info.width, height = raw.info.height, pixels = raw.data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * pixels[i * 3] + 0.587 * pixels[i * 3 + 1] + 0.114 * pixels[i * 3 + 2]);
  let threshold = otsuThreshold(gray);
  let binary;
  if (settings.thresholdMode === 'global') {
    threshold = clamp(Math.round(settings.threshold), 0, 255);
    binary = Uint8Array.from(gray, v => v < threshold ? 1 : 0);
  } else if (settings.thresholdMode === 'adaptive') {
    binary = adaptiveThreshold(gray, width, height, settings.adaptiveBlock, settings.adaptiveC);
  } else if (settings.thresholdMode === 'edge') {
    const mag = edgeMagnitude(gray, width, height);
    threshold = otsuThreshold(mag);
    binary = Uint8Array.from(mag, v => v > threshold ? 1 : 0);
  } else {
    binary = new Uint8Array(gray.length);
  }
  let polarity = settings.polarity;
  if (polarity === 'auto') {
    let fg = 0; for (const v of binary) fg += v;
    polarity = fg / (binary.length || 1) > 0.5 ? 'light' : 'dark';
  }
  if (polarity === 'light' && settings.thresholdMode !== 'none') for (let i = 0; i < binary.length; i++) binary[i] = binary[i] ? 0 : 1;
  if (settings.morphOpen > 0) binary = open(binary, width, height, Math.round(settings.morphOpen));
  if (settings.morphClose > 0) binary = close(binary, width, height, Math.round(settings.morphClose));
  let removed = [];
  if (settings.speckle > 1) { const r = removeSpeckles(binary, width, height, Math.round(settings.speckle)); binary = r.mask; removed = r.removed; }
  let filled = 0;
  if (settings.fillHoles) { const f = fillHoles(binary, width, height); binary = f.mask; filled = f.filled; }
  const previewRaw = Uint8Array.from(binary, v => v ? 0 : 255);
  const previewBuf = await sharp(previewRaw, { raw: { width, height, channels: 1 } }).png().toBuffer();
  return { ...decoded, pixels, gray, binary, width, height, threshold, polarity, removed, filled, preview: previewBuf.toString('base64') };
}

function qualityMetrics(decoded, prep) {
  const { gray, width, height } = prep;
  let sum = 0, sumSq = 0;
  for (const v of gray) { sum += v; sumSq += v * v; }
  const n = gray.length || 1;
  const mean = sum / n, std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  let lap = 0, lapSq = 0, high = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
    lap += l; lapSq += l * l;
    high += Math.abs(gray[i] - (gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width]) / 4);
  }
  const m = Math.max(1, (width - 2) * (height - 2));
  const blur = Math.sqrt(Math.max(0, lapSq / m - (lap / m) ** 2));
  let fg = 0; for (const v of prep.binary) fg += v;
  const { comps } = connectedComponents(prep.binary, width, height);
  const warnings = [];
  if (Math.min(width, height) < 600) warnings.push('Low resolution: fine geometry may be lost (estimate)');
  if (std < 25) warnings.push('Low contrast estimate: thresholding may be unstable');
  if (blur < 45) warnings.push('Blur estimate is high: edges may be imprecise');
  if (high / m > 18) warnings.push('Noise estimate is high: consider denoising');
  if (decoded.metadata?.format === 'jpeg' && decoded.buffer.length / (width * height) < 0.08) warnings.push('Strong JPEG compression suspected (estimate)');
  return {
    width, height, format: decoded.mime, checksum: decoded.checksum,
    foregroundCoverage: round(fg / n, 4), contrastEstimate: round(std, 2),
    blurEstimate: round(blur, 2), noiseEstimate: round(high / m, 2),
    components: comps.length, threshold: prep.threshold, polarity: prep.polarity,
    transparent: Boolean(decoded.metadata?.hasAlpha), warnings,
  };
}

function entityFromPath(points, opts) {
  const { tolerance, mode, allowCircle, allowEllipse, allowSpline, closed, id, source } = opts;
  const base = {
    id, source, fitMethod: 'trace', confidence: 0.7, residual: 0, tolerance,
    pointCount: points.length, warnings: [], closed: !!closed,
  };
  const line = fitLine(points);
  if (line && line.maxDev <= tolerance * 1.25 && pathLength(points) > 4) {
    return { ...base, type: 'LINE', layer: LAYERS.centerlines, fitMethod: 'total-least-squares', residual: line.rms, confidence: confidenceFromResidual(line.rms, tolerance), data: { start: line.start, end: line.end } };
  }
  const circle = allowCircle ? fitCircle(points) : null;
  if (circle && circle.coverage > 0.72 && circle.rms <= tolerance * 1.2 && circle.radius > 2) {
    if (closed && circle.coverage > 0.92) {
      return { ...base, type: 'CIRCLE', layer: LAYERS.curves, fitMethod: 'least-squares-circle', residual: circle.rms, confidence: confidenceFromResidual(circle.rms, tolerance, circle.coverage), data: { center: circle.center, radius: circle.radius } };
    }
    const angles = circle.angles;
    const span = Math.max(...angles) - Math.min(...angles);
    if (!closed && span > 25 && span < 340 && circle.coverage > 0.55) {
      return { ...base, type: 'ARC', layer: LAYERS.curves, fitMethod: 'least-squares-circle', residual: circle.rms, confidence: confidenceFromResidual(circle.rms, tolerance, circle.coverage), data: { center: circle.center, radius: circle.radius, startAngle: round(Math.min(...angles), 3), endAngle: round(Math.max(...angles), 3) } };
    }
  }
  if (allowEllipse && points.length > 14) {
    const ellipse = fitEllipse(points);
    if (ellipse && ellipse.rms <= tolerance * 1.3) {
      return { ...base, type: 'ELLIPSE', layer: LAYERS.curves, fitMethod: 'nonlinear-least-squares-ellipse', residual: ellipse.rms, confidence: confidenceFromResidual(ellipse.rms, tolerance), data: ellipse };
    }
  }
  const simple = rdp(closed ? points.concat([points[0]]) : points, tolerance);
  if (simple.length <= 2 && line) {
    return { ...base, type: 'LINE', layer: LAYERS.centerlines, fitMethod: 'rdp-line', residual: line.rms, confidence: confidenceFromResidual(line.rms, tolerance), data: { start: line.start, end: line.end } };
  }
  if (allowSpline && simple.length >= 5 && !closed) {
    const spline = splineFromPoints(points, false);
    if (spline && spline.rms <= tolerance * 2) {
      return { ...base, type: 'SPLINE', layer: LAYERS.curves, fitMethod: 'catmull-rom-b-spline', residual: spline.rms, confidence: confidenceFromResidual(spline.rms, tolerance), data: { controlPoints: spline.controlPoints, degree: spline.degree, closed: false } };
    }
  }
  const verts = simplifyClosed(points, tolerance);
  return {
    ...base, type: 'LWPOLYLINE', layer: mode === 'boundary' ? LAYERS.outlines : LAYERS.centerlines,
    fitMethod: 'rdp-polyline-fallback', residual: round(tolerance, 3),
    confidence: 0.62, warnings: ['Compact primitive fit failed; used tolerance-bounded polyline fallback'],
    data: { vertices: verts, closed: !!closed },
  };
}

function addEntityData(e) {
  if (e.data) return e;
  const d = {};
  if (e.type === 'LINE') { d.start = e.start; d.end = e.end; }
  else if (e.type === 'CIRCLE' || e.type === 'ARC') { d.center = e.center; d.radius = e.radius; if (e.type === 'ARC') { d.startAngle = e.startAngle; d.endAngle = e.endAngle; } }
  else if (e.type === 'ELLIPSE') { d.center = e.center; d.majorEnd = e.majorEnd; d.ratio = e.ratio; d.startParam = e.startParam; d.endParam = e.endParam; }
  else if (e.type === 'SPLINE') { d.controlPoints = e.controlPoints; d.degree = e.degree; d.closed = e.closed; }
  else if (e.type === 'LWPOLYLINE') { d.vertices = e.vertices || e.points; d.closed = e.closed; }
  else if (e.type === 'POINT') { d.point = e.point; }
  return { ...e, data: d };
}

export async function runStage(stage, project, settings, mode, prior = {}) {
  const prep = await preprocessImage(project, settings);
  const quality = qualityMetrics({ ...project, buffer: prep.buffer, metadata: prep.metadata }, prep);
  if (stage === 'decode') return { quality, preview: prep.preview, width: prep.width, height: prep.height };
  if (stage === 'preprocess') {
    const { comps } = connectedComponents(prep.binary, prep.width, prep.height);
    return { quality, preview: prep.preview, width: prep.width, height: prep.height, removed: prep.removed, filled: prep.filled, components: comps.length };
  }
  const tol = clamp(Number(settings.simplify) || 1.4, 0.2, 20);
  if (stage === 'trace') {
    if (mode === 'color' || mode === 'mixed') {
      const palette = quantizePixels(prep.pixels, prep.width, prep.height, settings.maxColors);
      const seg = segmentRegions(prep.pixels, prep.width, prep.height, palette, settings.colorTolerance);
      const removed = [];
      const active = seg.regions.filter(r => {
        if (r.area >= (settings.minArea || 40)) return true;
        removed.push({ id: r.id, area: r.area, hex: r.hex });
        return false;
      });
      const regions = [];
      for (const r of active) {
        const { mask, count } = regionMask(seg.labels, prep.width, prep.height, r.id);
        const contours = traceContours(mask, prep.width, prep.height, 500);
        const loops = contours.filter(c => c.area > 4).map(c => ({ points: simplifyClosed(c.points, tol), hole: c.hole, area: c.area }));
        if (!loops.length) continue;
        regions.push({ ...r, area: count, loops: loops.map(l => l.points), holes: loops.filter(l => l.hole).length, strategy: mode === 'mixed' ? (r.area > 4000 ? 'solid' : 'boundary') : 'solid', confidence: round(clamp(0.95 - loops.reduce((a, l) => a + selfIntersections(l.points), 0) * 0.05, 0.4, 0.99), 3) });
      }
      return { quality, preview: prep.preview, palette, regions, removedRegions: removed, traced: { regionCount: regions.length } };
    }
    if (mode === 'boundary') {
      const contours = traceContours(prep.binary, prep.width, prep.height);
      const paths = contours.map(c => ({ points: simplifyClosed(c.points, tol), closed: true, hole: c.hole, area: c.area, depth: c.depth }));
      const selfInt = paths.reduce((a, p) => a + selfIntersections(p.points), 0);
      return { quality, preview: prep.preview, paths, traced: { contourCount: paths.length, holes: paths.filter(p => p.hole).length, selfIntersections: selfInt } };
    }
    let skel = zhangSuen(prep.binary, prep.width, prep.height);
    let traced = traceSkeletonPaths(skel, prep.width, prep.height);
    let paths = traced.paths;
    if (settings.snapTolerance > 0) {
      // Conservative endpoint snap: collapse endpoints closer than tolerance.
      for (const p of paths) {
        for (const idx of [0, p.length - 1]) {
          let best = null, bd = settings.snapTolerance;
          for (const q of paths) if (q !== p) for (const j of [0, q.length - 1]) {
            const d = Math.hypot(p[idx][0] - q[j][0], p[idx][1] - q[j][1]);
            if (d > 0 && d < bd) { bd = d; best = q[j]; }
          }
          if (best) p[idx] = best;
        }
      }
    }
    if (settings.gapTolerance > 0) { const b = bridgeGaps(paths, settings.gapTolerance); paths = b.paths; traced.joined = b.joined; }
    const pruned = prunePaths(paths, settings.keepBranches ? 0 : (settings.minBranch || 4));
    paths = pruned.kept.map(p => rdp(p, tol));
    return { quality, preview: prep.preview, paths: paths.map(p => ({ points: p, closed: false })), traced: { ...traced, pruned: pruned.removed, pathCount: paths.length } };
  }
  if (stage === 'fit') {
    const model = createModel(project, mode, settings, { transform: finalizeTransform(settings.scale, project, settings) });
    const warnings = [];
    if (mode === 'color' || mode === 'mixed') {
      const regions = prior.regions || [];
      for (const r of regions) {
        const strategy = r.strategy || 'solid';
        if (strategy === 'ignore') continue;
        if (strategy === 'boundary') {
          const e = entityFromPath(r.loops[0], { tolerance: tol, mode: 'boundary', allowCircle: true, allowEllipse: true, allowSpline: false, closed: true, id: `b-${r.id}`, source: `region:${r.id}` });
          model.entities.push({ ...addEntityData(e), color: r.hex, layer: LAYERS.boundaries });
          continue;
        }
        const loops = r.loops.map(l => l.map(p => [round(p[0], 2), round(p[1], 2)]));
        model.entities.push({
          id: `hatch-${r.id}`, type: 'HATCH', layer: LAYERS.fills, color: r.hex, source: `region:${r.id}`,
          fitMethod: 'lab-region-contour', confidence: r.confidence, residual: 0, tolerance: tol,
          pointCount: loops.reduce((a, l) => a + l.length, 0), warnings: [], data: { loops },
        });
        // Boundaries are always present in the canonical model so they can be
        // toggled, recoloured and reclassified independently. Viewport/layer
        // visibility controls do not remove CAD entities.
        model.entities.push({
          id: `rb-${r.id}`, type: 'LWPOLYLINE', layer: LAYERS.boundaries, color: '#333333',
          source: `region:${r.id}`, fitMethod: 'contour-boundary', confidence: r.confidence,
          residual: 0, tolerance: tol, pointCount: loops[0].length, warnings: [],
          data: { vertices: loops[0], closed: true },
        });
        model.regions.push({ id: r.id, hex: r.hex, area: r.area, holes: r.holes, strategy, confidence: r.confidence });
      }
      model.removedRegions = prior.removedRegions || [];
      model.palette = prior.palette || [];
    } else {
      const paths = prior.paths || [];
      for (let i = 0; i < paths.length; i++) {
        const p = paths[i];
        if (!p.points || p.points.length < 2) continue;
        const e = addEntityData(entityFromPath(p.points, {
          tolerance: tol, mode, allowCircle: settings.detectCircles !== false,
          allowEllipse: settings.detectEllipses !== false, allowSpline: settings.fitSplines !== false,
          closed: !!p.closed, id: `e-${i + 1}`, source: mode === 'boundary' ? `contour:${i + 1}` : `skeleton-path:${i + 1}`,
        }));
        if (mode === 'boundary') { e.layer = LAYERS.outlines; e.color = '#1f2937'; }
        else e.color = '#1d4ed8';
        if (e.confidence < 0.65) { e.layer = LAYERS.low; warnings.push(`${e.id}: low confidence (${e.confidence}) — review recommended`); }
        for (const w of e.warnings || []) warnings.push(`${e.id}: ${w}`);
        model.entities.push(e);
      }
      model.regions = (prior.regions || []).map(r => ({ ...r }));
    }
    if (prior.traced) model.stats = { ...prior.traced };
    model.warnings = [...warnings, ...(prior.quality?.warnings || [])];
    model.stats.quality = prior.quality || null;
    return { model };
  }
  if (stage === 'validate') {
    const model = prior.model;
    if (!model) throw new Error('Model missing before validation');
    const validation = validateModel(model);
    return { model, validation };
  }
  throw new Error('Unknown pipeline stage');
}
