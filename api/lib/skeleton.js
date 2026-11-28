import { connectedComponents } from './morph.js';

export function zhangSuen(mask, width, height, maxIterations = 100) {
  const img = mask.slice();
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? 0 : img[y * width + x];
  let changed = true, iterations = 0;
  while (changed && iterations++ < maxIterations) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove = [];
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (!img[i]) continue;
        const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
        const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
        const n = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (n < 2 || n > 6) continue;
        let seq = 0;
        const arr = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
        for (let k = 0; k < 8; k++) if (arr[k] === 0 && arr[k + 1] === 1) seq++;
        if (seq !== 1) continue;
        if (pass === 0) {
          if (p2 * p4 * p6 !== 0) continue;
          if (p4 * p6 * p8 !== 0) continue;
        } else {
          if (p2 * p4 * p8 !== 0) continue;
          if (p2 * p6 * p8 !== 0) continue;
        }
        remove.push(i);
      }
      if (remove.length) { for (const i of remove) img[i] = 0; changed = true; }
    }
  }
  return img;
}

const NB = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];

export function traceSkeletonPaths(skel, width, height, options = {}) {
  const deg = new Uint8Array(skel.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (!skel[i]) continue;
    let d = 0;
    for (const [dx, dy] of NB) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || !skel[ny * width + nx]) continue;
      // A 2x2 foreground block is a single local thickness artifact, not a
      // four-way junction. Ignore the diagonal edge when both orthogonal
      // neighbours exist so degree reflects true topology.
      if (dx && dy && skel[y * width + nx] && skel[ny * width + x]) continue;
      d++;
    }
    deg[i] = d;
  }
  const visited = new Uint8Array(skel.length);
  const paths = [];
  const walk = (start) => {
    const pts = [];
    let cur = start, prev = -1, guard = 0;
    while (cur >= 0 && guard++ < skel.length) {
      const x = cur % width, y = (cur / width) | 0;
      pts.push([x, y]);
      visited[cur] = 1;
      if (cur !== start && (deg[cur] !== 2 || visited[cur] && deg[cur] > 2)) break;
      let next = -1;
      for (const [dx, dy] of NB) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (n === prev || !skel[n]) continue;
        if (deg[n] === 1 || deg[n] > 2 || !visited[n]) { next = n; break; }
      }
      if (next < 0) {
        for (const [dx, dy] of NB) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (n !== prev && skel[n]) { next = n; break; }
        }
      }
      if (next < 0) break;
      prev = cur; cur = next;
      if (cur === start) { pts.push([start % width, (start / width) | 0]); break; }
    }
    if (pts.length >= 2) paths.push(pts);
  };
  for (let i = 0; i < skel.length; i++) if (skel[i] && deg[i] === 1 && !visited[i]) walk(i);
  for (let i = 0; i < skel.length; i++) if (skel[i] && deg[i] > 2 && !visited[i]) {
    for (const [dx, dy] of NB) {
      const x = i % width + dx, y = ((i / width) | 0) + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const n = y * width + x;
      if (skel[n] && deg[n] === 1 && !visited[n]) walk(n);
    }
    if (!visited[i]) walk(i);
  }
  for (let i = 0; i < skel.length; i++) if (skel[i] && deg[i] === 2 && !visited[i]) walk(i);
  const { comps } = connectedComponents(skel, width, height);
  return { paths, endpoints: Array.from(deg).reduce((a, d) => a + (d === 1 ? 1 : 0), 0), junctions: Array.from(deg).reduce((a, d) => a + (d > 2 ? 1 : 0), 0), components: comps.length };
}

export function prunePaths(paths, minLength) {
  if (!minLength || minLength <= 1) return { kept: paths, removed: [] };
  const kept = [], removed = [];
  for (const p of paths) {
    let len = 0;
    for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (len < minLength) removed.push({ points: p.length, length: Number(len.toFixed(2)) });
    else kept.push(p);
  }
  return { kept, removed };
}

export function bridgeGaps(paths, tolerance) {
  if (!tolerance || tolerance <= 0) return { paths, joined: 0 };
  const ends = [];
  paths.forEach((p, pi) => {
    ends.push({ pi, end: 'first', pt: p[0] });
    ends.push({ pi, end: 'last', pt: p[p.length - 1] });
  });
  const used = new Set();
  let joined = 0;
  for (let i = 0; i < ends.length; i++) {
    if (used.has(i)) continue;
    let best = -1, bestD = tolerance;
    for (let j = i + 1; j < ends.length; j++) {
      if (used.has(j) || ends[i].pi === ends[j].pi) continue;
      const d = Math.hypot(ends[i].pt[0] - ends[j].pt[0], ends[i].pt[1] - ends[j].pt[1]);
      if (d < bestD) { bestD = d; best = j; }
    }
    if (best >= 0) {
      const a = paths[ends[i].pi], b = paths[ends[best].pi];
      const aa = ends[i].end === 'first' ? a.slice().reverse() : a.slice();
      const bb = ends[best].end === 'first' ? b.slice() : b.slice().reverse();
      paths[ends[i].pi] = aa.concat(bb);
      paths[ends[best].pi] = [];
      used.add(i); used.add(best); joined++;
    }
  }
  return { paths: paths.filter(p => p.length > 1), joined };
}
