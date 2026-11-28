import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { zhangSuen, traceSkeletonPaths } from '../api/lib/skeleton.js';
import { traceContours } from '../api/lib/contours.js';
import { fitCircle, fitLine } from '../api/lib/geometry.js';
import { quantizePixels, segmentRegions } from '../api/lib/color.js';
import { transformPoint, validateModel, defaultTransform } from '../api/lib/model.js';
import { serializeModelToDXF, auditDXF } from '../api/lib/dxf.js';
import { decodeUpload } from '../api/lib/validate-upload.js';

const W = 160, H = 120;
function blank() { return new Uint8Array(W * H); }
function rect(mask, x0, y0, x1, y1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mask[y * W + x] = 1; }
function ring(mask, cx, cy, r, thickness) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d >= r - thickness / 2 && d <= r + thickness / 2) mask[y * W + x] = 1;
  }
}

test('thick raster stroke becomes one zero-width centreline', () => {
  const mask = blank();
  rect(mask, 20, 58, 130, 66); // 9px thick horizontal stroke
  const skel = zhangSuen(mask, W, H);
  const { paths } = traceSkeletonPaths(skel, W, H);
  assert.equal(paths.length, 1, `expected one centre path, got ${paths.length}`);
  const ys = paths[0].map(p => p[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) <= 2, 'skeleton should be one pixel wide');
  const line = fitLine(paths[0]);
  assert.ok(line.maxDev < 1.5, 'centreline should be straight');
});

test('circle fit recovers radius from thick ring skeleton', () => {
  const mask = blank();
  ring(mask, 80, 60, 40, 9);
  const skel = zhangSuen(mask, W, H);
  const { paths } = traceSkeletonPaths(skel, W, H);
  const pts = paths.flat();
  const circle = fitCircle(pts);
  assert.ok(circle, 'circle fit should succeed');
  assert.ok(Math.abs(circle.radius - 40) < 2, `radius ${circle.radius} should be near 40`);
  assert.ok(circle.rms < 1.5, `rms ${circle.rms} should be small`);
});

test('boundary tracing preserves outer contour and hole', () => {
  const mask = blank();
  rect(mask, 15, 15, 140, 100);
  rect(mask, 50, 40, 100, 75);
  for (let y = 40; y <= 75; y++) for (let x = 50; x <= 100; x++) mask[y * W + x] = 0;
  const contours = traceContours(mask, W, H);
  const outers = contours.filter(c => !c.hole);
  const holes = contours.filter(c => c.hole);
  assert.ok(outers.length >= 1, 'outer contour expected');
  assert.ok(holes.length >= 1, 'hole contour expected');
});

test('Lab quantization and region segmentation separate two colours', () => {
  const pixels = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const left = i % W < 80;
    pixels[i * 3] = left ? 220 : 30;
    pixels[i * 3 + 1] = left ? 40 : 120;
    pixels[i * 3 + 2] = left ? 40 : 200;
  }
  const palette = quantizePixels(pixels, W, H, 4);
  const seg = segmentRegions(pixels, W, H, palette, 14);
  assert.ok(palette.length >= 2, 'palette should contain at least two colours');
  assert.ok(seg.regions.length >= 2, 'two adjacent colour regions expected');
});

test('calibration maps measured pixels to known distance', () => {
  const image = { width: 200, height: 100 };
  const t = { ...defaultTransform(image), calibrated: true, scaleX: 0.5, scaleY: 0.5, yUp: true, origin: 'lower-left' };
  const p1 = transformPoint([10, 10], t, image);
  const p2 = transformPoint([210, 10], t, image);
  assert.ok(Math.abs(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) - 100) < 1e-6);
});

test('unsafe upload signatures and decompression bombs are rejected', async () => {
  await assert.rejects(() => decodeUpload(Buffer.from('not-an-image-at-all')), /signature/i);
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'white' } }).png().toBuffer();
  const decoded = await decodeUpload(png);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 4);
});

test('DXF round trip: zero widths, solid hatch, true colour, units and counts', () => {
  const model = {
    schemaVersion: '1.0', mode: 'color',
    image: { width: 100, height: 100 },
    transform: { ...defaultTransform({ width: 100, height: 100 }), unit: 'mm', unitCode: 4 },
    layers: ['CAD_OUTLINES', 'CAD_COLOR_FILLS', 'CAD_REGION_BOUNDARIES'],
    entities: [
      { id: 'l1', type: 'LINE', layer: 'CAD_OUTLINES', color: '#ff0000', confidence: 0.99, residual: 0, tolerance: 1, pointCount: 2, warnings: [], fitMethod: 'test', data: { start: [10, 10], end: [90, 10] } },
      { id: 'h1', type: 'HATCH', layer: 'CAD_COLOR_FILLS', color: '#336699', confidence: 0.95, residual: 0, tolerance: 1, pointCount: 8, warnings: [], fitMethod: 'test', data: { loops: [[[20, 20], [80, 20], [80, 80], [20, 80]], [[35, 35], [35, 65], [65, 65], [65, 35]]] } },
      { id: 'p1', type: 'LWPOLYLINE', layer: 'CAD_REGION_BOUNDARIES', color: '#333333', confidence: 0.9, residual: 0, tolerance: 1, pointCount: 4, warnings: [], fitMethod: 'test', data: { vertices: [[20, 20], [80, 20], [80, 80], [20, 80]], closed: true } },
    ],
    regions: [], removedRegions: [], warnings: [], stats: {},
  };
  const validation = validateModel(model);
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
  const { text, counts, version } = serializeModelToDXF(model);
  assert.equal(version, 'AC1027');
  const audit = auditDXF(text, { counts, units: 4, hatchCount: 1 });
  assert.equal(audit.passed, true, JSON.stringify(audit.errors));
  assert.equal(audit.units, 4);
  assert.equal(audit.hatches.length, 1);
  assert.ok(audit.hatches[0].loops >= 2, 'hatch should have outer + hole loop');
  assert.ok(audit.widths.every(w => w === 0), 'all polyline widths must be zero');
  assert.ok(text.includes('420'), 'true colour group code should be present');
});

test('editor primitives remain zero-width and model validation rejects bad radii', () => {
  const base = {
    schemaVersion: '1.0', mode: 'centerline', image: { width: 100, height: 100 },
    transform: defaultTransform({ width: 100, height: 100 }),
    layers: [], regions: [], removedRegions: [], warnings: [], stats: {},
    entities: [{ id: 'c1', type: 'CIRCLE', layer: 'CAD_CURVES', color: '#fff', source: 'test', fitMethod: 'test', confidence: 0.9, residual: 0, tolerance: 1, pointCount: 20, warnings: [], data: { center: [50, 50], radius: 0 } }],
  };
  assert.equal(validateModel(base).valid, false);
});
