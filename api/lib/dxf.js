import {
  DxfWriter, point3d, point2d, HatchBoundaryPaths, HatchPolylineBoundary,
  HatchPredefinedPatterns, PathTypeFlag, LWPolylineFlags, SplineFlags,
  TrueColor, pattern
} from '@tarikjabiri/dxf';
import DxfParser from 'dxf-parser';
import { aciFromHex, hexToRgb, round } from './util.js';
import { transformPoint, modelBounds, UNIT_CODES } from './model.js';

const DXF_VERSION = 'AC1027'; // DXF 2013

function entityOptions(e) {
  const hex = e.color || '#ffffff';
  const rgb = hexToRgb(hex);
  return {
    layerName: e.layer,
    colorNumber: aciFromHex(hex),
    trueColor: TrueColor.fromRGB(rgb.r, rgb.g, rgb.b),
  };
}

function hatchPaths(loops) {
  const paths = new HatchBoundaryPaths();
  paths.polylineBoundaries = [];
  // The library writes one path-type flag for all loops; DXF requires the outer
  // loop to be marked External and inner loops to be plain polyline boundaries.
  // Extend the library object with a per-loop writer that still uses its own
  // HatchPolylineBoundary serializer.
  paths.dxfy = (dx) => {
    for (let i = 0; i < loops.length; i++) {
      const flag = i === 0
        ? PathTypeFlag.External | PathTypeFlag.Polyline
        : PathTypeFlag.Polyline;
      dx.push(92, flag);
      const bp = new HatchPolylineBoundary(loops[i].map(p => point2d(p[0], p[1])));
      bp.dxfy(dx);
    }
  };
  return paths;
}

export function serializeModelToDXF(model) {
  const dxf = new DxfWriter();
  dxf.setUnits(UNIT_CODES[model.transform.unit] ?? 0);
  dxf.setVariable('$ACADVER', { 1: DXF_VERSION });
  const bounds = modelBounds(model);
  dxf.setVariable('$EXTMIN', { 10: bounds.minX, 20: bounds.minY, 30: 0 });
  dxf.setVariable('$EXTMAX', { 10: bounds.maxX, 20: bounds.maxY, 30: 0 });
  for (const layer of model.layers || []) {
    const l = dxf.addLayer(layer, 7, 'Continuous');
    l.trueColor = TrueColor.fromRGB(200, 200, 200);
  }
  const tp = p => { const q = transformPoint(p, model.transform, model.image); return point3d(q[0], q[1], 0); };
  const t2 = p => { const q = transformPoint(p, model.transform, model.image); return point2d(q[0], q[1]); };
  const counts = {};
  for (const e of model.entities || []) {
    const opt = entityOptions(e);
    const d = e.data || {};
    switch (e.type) {
      case 'LINE': dxf.addLine(tp(d.start), tp(d.end), opt); break;
      case 'CIRCLE': dxf.addCircle(tp(d.center), Math.abs(d.radius * model.transform.scaleX), opt); break;
      case 'ARC': dxf.addArc(tp(d.center), Math.abs(d.radius * model.transform.scaleX), d.startAngle, d.endAngle, opt); break;
      case 'ELLIPSE': {
        const c = tp(d.center), m = tp(d.majorEnd);
        dxf.addEllipse(c, { x: m.x - c.x, y: m.y - c.y, z: 0 }, d.ratio, d.startParam ?? 0, d.endParam ?? Math.PI * 2, opt);
        break;
      }
      case 'LWPOLYLINE': {
        const verts = d.vertices.map(p => ({ point: t2(p), startingWidth: 0, endWidth: 0, bulge: 0 }));
        dxf.addLWPolyline(verts, {
          ...opt, constantWidth: 0, thickness: 0,
          flags: d.closed ? LWPolylineFlags.Closed : 0,
        });
        break;
      }
      case 'SPLINE': {
        const cps = d.controlPoints.map(tp);
        dxf.addSpline({
          controlPoints: cps,
          degreeCurve: d.degree || 3,
          flags: SplineFlags.Planar | (d.closed ? SplineFlags.Closed : 0),
        }, opt);
        break;
      }
      case 'POINT': { const q = tp(d.point); dxf.addPoint(q.x, q.y, 0, opt); break; }
      case 'HATCH': {
        const hex = e.color || '#ffffff';
        dxf.addHatch(hatchPaths(d.loops), pattern({ name: HatchPredefinedPatterns.SOLID }), {
          ...opt, colorNumber: aciFromHex(hex),
        });
        break;
      }
      default: continue;
    }
    counts[e.type] = (counts[e.type] || 0) + 1;
  }
  return { text: dxf.stringify(), counts, version: DXF_VERSION };
}

function rawEntities(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const groups = [];
  for (let i = 0; i + 1 < lines.length; i += 2) groups.push([Number(lines[i]), lines[i + 1]]);
  const out = [];
  let inEntities = false;
  let current = null;
  for (let i = 0; i < groups.length; i++) {
    const [code, value] = groups[i];
    if (code === 0 && value === 'SECTION' && groups[i + 1]?.[1] === 'ENTITIES') { inEntities = true; i++; continue; }
    if (!inEntities) continue;
    if (code === 0 && value === 'ENDSEC') break;
    if (code === 0) { current = { type: value, groups: [] }; out.push(current); continue; }
    if (current) current.groups.push([code, value]);
  }
  return out;
}

const groupValues = (entity, code) => entity.groups.filter(g => g[0] === code).map(g => g[1]);

export function auditDXF(text, expected) {
  const parser = new DxfParser();
  let parsed;
  try { parsed = parser.parseSync(text); }
  catch (err) { return { passed: false, errors: ['DXF could not be reopened: ' + err.message], counts: {}, layers: [], units: 0, hatches: [], widths: [] }; }
  const raw = rawEntities(text);
  const errors = [], warnings = [];
  const counts = {};
  for (const e of raw) counts[e.type] = (counts[e.type] || 0) + 1;
  for (const [type, n] of Object.entries(expected.counts || {})) {
    if ((counts[type] || 0) !== n) errors.push(`Entity count mismatch for ${type}: expected ${n}, found ${counts[type] || 0}`);
  }
  const layerTable = parsed.tables?.layer?.layers || {};
  const layerNames = new Set(Object.keys(layerTable));
  for (const e of raw) {
    const layer = groupValues(e, 8)[0];
    if (layer && !layerNames.has(layer)) errors.push(`Entity references missing layer ${layer}`);
  }
  const units = parsed.header?.$INSUNITS ?? 0;
  if (units !== (expected.units ?? 0)) errors.push(`Unit metadata mismatch: expected ${expected.units}, found ${units}`);
  const widths = [];
  const hatches = [];
  for (const e of raw) {
    if (e.type === 'LWPOLYLINE') {
      const w = Number(groupValues(e, 43)[0] || 0);
      widths.push(w);
      if (w !== 0) errors.push(`LWPOLYLINE has non-zero constant width`);
      for (const sw of groupValues(e, 40)) if (Number(sw) !== 0) errors.push('LWPOLYLINE has non-zero vertex start width');
      for (const ew of groupValues(e, 41)) if (Number(ew) !== 0) errors.push('LWPOLYLINE has non-zero vertex end width');
    }
    if (e.type === 'HATCH') {
      const pattern = groupValues(e, 2)[0];
      const solid = Number(groupValues(e, 70)[0] || 0);
      const loopFlags = groupValues(e, 92).map(Number);
      const loopSizes = groupValues(e, 93).map(Number);
      if (pattern !== 'SOLID' || solid !== 1) errors.push('HATCH is not a SOLID fill');
      if (!loopFlags.length) errors.push('HATCH has no boundary loops');
      if (loopFlags[0] !== (loopFlags[0] | 1)) errors.push('HATCH outer loop is not marked External');
      loopSizes.forEach((n, i) => { if (n < 3) errors.push(`HATCH loop ${i} is degenerate`); });
      hatches.push({ loops: loopFlags.length, vertices: loopSizes, trueColor: Number(groupValues(e, 420)[0] ?? 0), solidFill: solid });
    }
    for (const [code, value] of e.groups) {
      if ([10, 20, 30, 11, 21, 31, 40, 41, 50, 51].includes(code) && !Number.isFinite(Number(value))) errors.push(`Entity ${e.type} has non-finite coordinate/parameter`);
    }
  }
  if (raw.some(e => e.type === 'MLINE')) errors.push('MLINE entities are forbidden');
  const rgbCount = raw.reduce((n, e) => n + groupValues(e, 420).filter(v => Number(v) > 0).length, 0);
  if ((expected.hatchCount || 0) > 0 && rgbCount < (expected.hatchCount || 0)) warnings.push('Some entities did not serialize true-colour attributes');
  return {
    passed: errors.length === 0, errors, warnings, counts, layers: [...layerNames], units, hatches, widths,
    entityCount: raw.length, reader: { parser: 'dxf-parser 1.1.2', rawGroupAudit: true },
  };
}

export function generateSVG(model, options = {}) {
  const w = model.image?.width || 1000, h = model.image?.height || 1000;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`, `<rect width="${w}" height="${h}" fill="#ffffff"/>`];
  const fmt = p => `${round(p[0], 2)},${round(p[1], 2)}`;
  for (const e of model.entities || []) {
    const d = e.data || {}, color = e.color || '#111827';
    const stroke = `stroke="${color}" fill="none" stroke-width="0.6"`;
    if (e.type === 'LINE') parts.push(`<line x1="${d.start[0]}" y1="${d.start[1]}" x2="${d.end[0]}" y2="${d.end[1]}" ${stroke}/>`);
    else if (e.type === 'CIRCLE') parts.push(`<circle cx="${d.center[0]}" cy="${d.center[1]}" r="${d.radius}" ${stroke}/>`);
    else if (e.type === 'ARC') {
      const a = d.startAngle * Math.PI / 180, b = d.endAngle * Math.PI / 180;
      const x1 = d.center[0] + d.radius * Math.cos(a), y1 = d.center[1] + d.radius * Math.sin(a);
      const x2 = d.center[0] + d.radius * Math.cos(b), y2 = d.center[1] + d.radius * Math.sin(b);
      const large = (d.endAngle - d.startAngle) % 360 > 180 ? 1 : 0;
      parts.push(`<path d="M ${x1} ${y1} A ${d.radius} ${d.radius} 0 ${large} 1 ${x2} ${y2}" ${stroke}/>`);
    } else if (e.type === 'LWPOLYLINE') parts.push(`<polyline points="${d.vertices.map(fmt).join(' ')}" ${d.closed ? 'fill="none"' : ''} ${stroke}/>`);
    else if (e.type === 'SPLINE') {
      const c = d.controlPoints;
      let path = `M ${fmt(c[0])}`;
      for (let i = 1; i < c.length; i += 3) {
        const a = c[i], b = c[i + 1] || a, cc = c[i + 2] || b;
        path += ` C ${fmt(a)} ${fmt(b)} ${fmt(cc)}`;
      }
      parts.push(`<path d="${path}" ${stroke}/>`);
    } else if (e.type === 'POINT') parts.push(`<circle cx="${d.point[0]}" cy="${d.point[1]}" r="1.5" fill="${color}"/>`);
    else if (e.type === 'HATCH') {
      const loops = d.loops.map(loop => loop.map(fmt).join(' ')).join(' ');
      parts.push(`<path d="${d.loops.map(loop => 'M ' + loop.map(fmt).join(' L ') + ' Z').join(' ')}" fill="${e.color}" fill-rule="evenodd" stroke="none"/>`);
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}
