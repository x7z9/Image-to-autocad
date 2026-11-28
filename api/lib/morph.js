export function dilate(mask, width, height, radius = 1) {
  if (radius <= 0) return mask.slice();
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let v = 0;
    for (let dy = -radius; dy <= radius && !v; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && mask[ny * width + nx]) { v = 1; break; }
    }
    out[y * width + x] = v;
  }
  return out;
}

export function erode(mask, width, height, radius = 1) {
  if (radius <= 0) return mask.slice();
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let v = 1;
    for (let dy = -radius; dy <= radius && v; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || !mask[ny * width + nx]) { v = 0; break; }
    }
    out[y * width + x] = v;
  }
  return out;
}

export const open = (m, w, h, r) => dilate(erode(m, w, h, r), w, h, r);
export const close = (m, w, h, r) => erode(dilate(m, w, h, r), w, h, r);

export function connectedComponents(mask, width, height) {
  const labels = new Int32Array(mask.length).fill(-1);
  const comps = [];
  const stack = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i] !== -1) continue;
    const id = comps.length;
    let count = 0, minX = width, minY = height, maxX = 0, maxY = 0;
    stack.push(i); labels[i] = id;
    while (stack.length) {
      const p = stack.pop();
      const x = p % width, y = (p / width) | 0;
      count++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (mask[n] && labels[n] === -1) { labels[n] = id; stack.push(n); }
      }
    }
    comps.push({ id, count, minX, minY, maxX, maxY });
  }
  return { labels, comps };
}

export function removeSpeckles(mask, width, height, minArea) {
  if (minArea <= 1) return { mask, removed: [] };
  const { labels, comps } = connectedComponents(mask, width, height);
  const removed = [];
  const out = new Uint8Array(mask.length);
  for (const c of comps) {
    if (c.count < minArea) { removed.push({ area: c.count, x: c.minX, y: c.minY }); continue; }
    for (let i = 0; i < labels.length; i++) if (labels[i] === c.id) out[i] = 1;
  }
  return { mask: out, removed };
}

export function fillHoles(mask, width, height) {
  const out = mask.slice();
  const seen = new Uint8Array(mask.length);
  const stack = [];
  const isEdge = (x, y) => x === 0 || y === 0 || x === width - 1 || y === height - 1;
  for (let x = 0; x < width; x++) { stack.push(x); stack.push((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { stack.push(y * width); stack.push(y * width + width - 1); }
  while (stack.length) {
    const p = stack.pop();
    if (p < 0 || p >= mask.length || seen[p] || mask[p]) continue;
    seen[p] = 1;
    const x = p % width, y = (p / width) | 0;
    if (isEdge(x, y)) continue;
    if (x > 0) stack.push(p - 1);
    if (x < width - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - width);
    if (y < height - 1) stack.push(p + width);
  }
  let filled = 0;
  for (let i = 0; i < mask.length; i++) if (!mask[i] && !seen[i]) { out[i] = 1; filled++; }
  return { mask: out, filled };
}
