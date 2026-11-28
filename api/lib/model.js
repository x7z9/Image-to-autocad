import { uid, round, clamp } from './util.js';

export const LAYERS = {
  centerlines: 'CAD_CENTERLINES',
  outlines: 'CAD_OUTLINES',
  curves: 'CAD_CURVES',
  fills: 'CAD_COLOR_FILLS',
  boundaries: 'CAD_REGION_BOUNDARIES',
  low: 'CAD_LOW_CONFIDENCE',
  reference: 'CAD_REFERENCE',
};

export const UNIT_CODES = { unitless: 0, mm: 4, cm: 5, m: 6, inches: 1, feet: 2 };

export function defaultTransform(image) {
  return {
    unit: 'unitless', unitCode: 0, calibrated: false, scaleX: 1, scaleY: 1,
    nonUniform: false, knownDistance: null, measuredPixels: null,
    origin: 'lower-left', originPoint: [0, image?.height || 0],
    yUp: true, rotationDeg: 0, mirrorX: false, mirrorY: false,
  };
}

export function createModel(project, mode, settings, extras = {}) {
  return {
    schemaVersion: '1.0',
    modelId: uid(),
    projectId: project.id,
    mode,
    createdAt: new Date().toISOString(),
    image: { width: project.width, height: project.height, checksum: project.checksum, name: project.source_name },
    transform: defaultTransform({ width: project.width, height: project.height }),
    settings,
    layers: Object.values(LAYERS),
    entities: [],
    regions: [],
    removedRegions: [],
    warnings: [],
    stats: {},
    ...extras,
  };
}

export function transformPoint(p, transform, image) {
  let x = Number(p[0]), y = Number(p[1]);
  if (transform.mirrorX) x = image.width - x;
  if (transform.mirrorY) y = image.height - y;
  if (transform.yUp) y = image.height - y;
  const ox = transform.origin === 'center' ? image.width / 2 : transform.origin === 'picked' ? transform.originPoint[0] : 0;
  const oy = transform.origin === 'center' ? image.height / 2 : transform.origin === 'picked' ? transform.originPoint[1] : (transform.yUp ? image.height : 0);
  x = (x - ox) * transform.scaleX;
  y = (y - oy) * transform.scaleY;
  const a = (transform.rotationDeg || 0) * Math.PI / 180;
  return [round(x * Math.cos(a) - y * Math.sin(a), 6), round(x * Math.sin(a) + y * Math.cos(a), 6)];
}

export function validateModel(model) {
  const errors = [], warnings = [];
  if (!model || model.schemaVersion !== '1.0') errors.push('Unsupported model schema');
  if (!Array.isArray(model?.entities)) errors.push('Missing entity array');
  const ids = new Set();
  const t = model?.transform || {};
  if (!Number.isFinite(t.scaleX) || t.scaleX <= 0 || !Number.isFinite(t.scaleY) || t.scaleY <= 0) errors.push('Invalid scale factors');
  (model?.entities || []).forEach((e, i) => {
    if (!e.id || ids.has(e.id)) errors.push(`Duplicate or missing entity id at index ${i}`);
    ids.add(e.id);
    if (!Number.isFinite(e.confidence) || e.confidence < 0 || e.confidence > 1) warnings.push(`Entity ${e.id} has no measured confidence`);
    const pts = entityPoints(e);
    if (!pts.length) errors.push(`Entity ${e.id} has no geometry`);
    for (const p of pts) if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) errors.push(`Entity ${e.id} has non-finite coordinates`);
    if ((e.type === 'CIRCLE' || e.type === 'ARC') && (!(e.data?.radius > 0))) errors.push(`Entity ${e.id} has invalid radius`);
    if (e.type === 'LWPOLYLINE' && e.data?.vertices?.length < 2) errors.push(`Entity ${e.id} has too few vertices`);
    if (e.type === 'HATCH' && (!e.data?.loops?.length || e.data.loops.some(l => l.length < 3))) errors.push(`Entity ${e.id} has invalid hatch loops`);
    if (e.confidence < 0.65) warnings.push(`Entity ${e.id} has low fit confidence (${e.confidence})`);
  });
  if (!model?.transform?.calibrated) warnings.push('Drawing is uncalibrated: coordinates are pixels/unitless, not physical units');
  return { valid: errors.length === 0, errors, warnings: [...(model?.warnings || []), ...warnings] };
}

export function entityPoints(e) {
  const d = e?.data || {};
  switch (e?.type) {
    case 'LINE': return [d.start, d.end].filter(Boolean);
    case 'POINT': return [d.point].filter(Boolean);
    case 'CIRCLE': case 'ARC': return [d.center].filter(Boolean);
    case 'ELLIPSE': return [d.center, d.majorEnd].filter(Boolean);
    case 'LWPOLYLINE': return d.vertices || [];
    case 'SPLINE': return d.controlPoints || [];
    case 'HATCH': return (d.loops || []).flat();
    default: return [];
  }
}

export function modelBounds(model) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const e of model.entities || []) for (const p of entityPoints(e)) {
    if (!p) continue;
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: model.image?.width || 1, maxY: model.image?.height || 1 };
  return { minX, minY, maxX, maxY };
}

export function finalizeTransform(transform, image, settings) {
  const t = { ...defaultTransform(image), ...(transform || {}) };
  const s = settings?.scale || {};
  if (s.calibrated && s.measuredPixels > 0 && s.knownDistance > 0) {
    const base = s.knownDistance / s.measuredPixels;
    t.calibrated = true;
    t.scaleX = base * (s.xFactor || 1);
    t.scaleY = base * (s.yFactor || 1);
    t.nonUniform = Math.abs((s.xFactor || 1) - (s.yFactor || 1)) > 1e-6;
    t.knownDistance = s.knownDistance;
    t.measuredPixels = s.measuredPixels;
  }
  if (s.unit && UNIT_CODES[s.unit] !== undefined) { t.unit = s.unit; t.unitCode = UNIT_CODES[s.unit]; }
  if (s.origin) t.origin = s.origin;
  if (s.originPoint) t.originPoint = s.originPoint;
  if (typeof s.yUp === 'boolean') t.yUp = s.yUp;
  if (typeof s.rotationDeg === 'number') t.rotationDeg = clamp(s.rotationDeg, -360, 360);
  if (typeof s.mirrorX === 'boolean') t.mirrorX = s.mirrorX;
  if (typeof s.mirrorY === 'boolean') t.mirrorY = s.mirrorY;
  return t;
}
