import { rgbToHex, clamp } from './util.js';

export function srgbToLinear(v) { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }

export function rgbToLab(r, g, b) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function labDistance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

function axisRange(box, axis) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < box.length; i++) { const v = box[i].lab[axis]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return hi - lo;
}

export function quantizePixels(pixels, width, height, maxColors = 12) {
  const k = clamp(Math.round(maxColors) || 12, 2, 64);
  const total = width * height;
  const step = Math.max(1, Math.floor(total / 8192));
  const samples = [];
  for (let i = 0; i < total; i += step) {
    const rgb = [pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]];
    samples.push({ rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]) });
  }
  // Deterministic median-cut in perceptual Lab space.
  let boxes = [samples];
  while (boxes.length < k) {
    let splitIdx = -1, bestSpread = 0, bestAxis = 0;
    for (let bi = 0; bi < boxes.length; bi++) {
      const box = boxes[bi];
      if (box.length < 2) continue;
      for (let a = 0; a < 3; a++) {
        const spread = axisRange(box, a);
        if (spread > bestSpread) { bestSpread = spread; splitIdx = bi; bestAxis = a; }
      }
    }
    if (splitIdx < 0 || bestSpread < 1) break;
    const box = boxes[splitIdx];
    box.sort((a, b) => a.lab[bestAxis] - b.lab[bestAxis]);
    const mid = box.length >> 1;
    boxes.splice(splitIdx, 1, box.slice(0, mid), box.slice(mid));
  }
  let centers = boxes.map(box => {
    const n = box.length || 1;
    const rgb = [0, 1, 2].map(c => Math.round(box.reduce((s, p) => s + p.rgb[c], 0) / n));
    return { rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]), count: box.length };
  });
  // Two deterministic Lloyd iterations over the bounded sample set.
  for (let it = 0; it < 2; it++) {
    const sums = centers.map(() => ({ s: [0, 0, 0], n: 0 }));
    for (const sample of samples) {
      let best = 0, bd = Infinity;
      for (let ci = 0; ci < centers.length; ci++) {
        const d = labDistance(sample.lab, centers[ci].lab);
        if (d < bd) { bd = d; best = ci; }
      }
      sums[best].s[0] += sample.rgb[0]; sums[best].s[1] += sample.rgb[1]; sums[best].s[2] += sample.rgb[2]; sums[best].n++;
    }
    centers = centers.map((c, ci) => {
      const s = sums[ci];
      if (!s.n) return c;
      const rgb = s.s.map(v => Math.round(v / s.n));
      return { rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]), count: s.n };
    });
  }
  centers.sort((a, b) => b.count - a.count);
  return centers.map((c, i) => ({ id: i, rgb: c.rgb, hex: rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]), lab: c.lab.map(v => Number(v.toFixed(2))), count: c.count }));
}

export function segmentRegions(pixels, width, height, palette, tolerance = 12) {
  const labels = new Int32Array(width * height).fill(-1);
  const labPalette = palette.map(p => p.lab);
  // 5-bit per channel lookup avoids recomputing Lab for every pixel.
  const cache = new Int16Array(32768);
  cache.fill(-9999);
  const classify = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const cached = cache[key];
    if (cached !== -9999) return cached;
    const lab = rgbToLab(r, g, b);
    let best = 0, bd = Infinity;
    for (let i = 0; i < labPalette.length; i++) {
      const d = labDistance(lab, labPalette[i]);
      if (d < bd) { bd = d; best = i; }
    }
    const result = bd <= tolerance * 3 ? best : -1;
    cache[key] = result;
    return result;
  };
  const regions = [];
  const stack = [];
  for (let i = 0; i < width * height; i++) {
    if (labels[i] !== -1) continue;
    const label = classify(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]);
    if (label < 0) { labels[i] = -2; continue; }
    const id = regions.length;
    let area = 0, sx = 0, sy = 0;
    stack.push(i); labels[i] = id;
    while (stack.length) {
      const p = stack.pop();
      const x = p % width, y = (p / width) | 0;
      area++; sx += x; sy += y;
      if (x > 0) {
        const n = p - 1;
        if (labels[n] === -1 && classify(pixels[n * 3], pixels[n * 3 + 1], pixels[n * 3 + 2]) === label) { labels[n] = id; stack.push(n); }
      }
      if (x < width - 1) {
        const n = p + 1;
        if (labels[n] === -1 && classify(pixels[n * 3], pixels[n * 3 + 1], pixels[n * 3 + 2]) === label) { labels[n] = id; stack.push(n); }
      }
      if (y > 0) {
        const n = p - width;
        if (labels[n] === -1 && classify(pixels[n * 3], pixels[n * 3 + 1], pixels[n * 3 + 2]) === label) { labels[n] = id; stack.push(n); }
      }
      if (y < height - 1) {
        const n = p + width;
        if (labels[n] === -1 && classify(pixels[n * 3], pixels[n * 3 + 1], pixels[n * 3 + 2]) === label) { labels[n] = id; stack.push(n); }
      }
    }
    regions.push({ id, paletteId: label, area, centroid: [Number((sx / area).toFixed(2)), Number((sy / area).toFixed(2))], hex: palette[label].hex });
  }
  return { labels, regions };
}

export function regionMask(labels, width, height, regionId) {
  const mask = new Uint8Array(width * height);
  let count = 0;
  for (let i = 0; i < mask.length; i++) if (labels[i] === regionId) { mask[i] = 1; count++; }
  return { mask, count };
}
