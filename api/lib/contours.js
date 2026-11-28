const NB = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a / 2;
}

export function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

export function rdp(points, epsilon) {
  if (points.length < 3) return points.slice();
  const sq = epsilon * epsilon;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const p1 = points[a], p2 = points[b];
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const len2 = dx * dx + dy * dy;
    let far = -1, farDist = sq;
    for (let i = a + 1; i < b; i++) {
      const p = points[i];
      let d;
      if (len2 === 0) d = (p[0] - p1[0]) ** 2 + (p[1] - p1[1]) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((p[0] - p1[0]) * dx + (p[1] - p1[1]) * dy) / len2));
        d = (p[0] - (p1[0] + t * dx)) ** 2 + (p[1] - (p1[1] + t * dy)) ** 2;
      }
      if (d > farDist) { farDist = d; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

export function traceContours(mask, width, height, maxContours = 4000) {
  const visited = new Uint8Array(mask.length);
  const contours = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? 0 : mask[y * width + x];
  const boundary = (x, y) => at(x, y) && (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1));
  for (let y = 0; y < height && contours.length < maxContours; y++) for (let x = 0; x < width && contours.length < maxContours; x++) {
    if (!boundary(x, y) || visited[y * width + x]) continue;
    const pts = [];
    let cx = x, cy = y, back = -1, guard = 0;
    let startDir = 6;
    do {
      const idx = cy * width + cx;
      visited[idx] = 1;
      pts.push([cx, cy]);
      let found = -1, foundDir = -1;
      for (let k = 1; k <= 8; k++) {
        const d = (startDir + k) % 8;
        const nx = cx + NB[d][0], ny = cy + NB[d][1];
        if (at(nx, ny)) { found = d; break; }
      }
      if (found < 0) break;
      const prevDir = (found + 7) % 8;
      back = prevDir;
      startDir = (found + 6) % 8;
      cx += NB[found][0]; cy += NB[found][1];
      if (pts.length > 4 && cx === x && cy === y) break;
    } while (guard++ < width * height);
    if (pts.length >= 3) contours.push(pts);
  }
  const withDepth = contours.map((pts, index) => {
    let depth = 0;
    for (let j = 0; j < contours.length; j++) {
      if (j === index) continue;
      if (pointInPolygon(pts[0], contours[j])) depth++;
    }
    return { index, points: pts, depth, hole: depth % 2 === 1, area: Math.abs(polygonArea(pts)) };
  });
  return withDepth;
}

export function selfIntersections(poly) {
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const seg = (a, b, c, d) => {
    const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  };
  let count = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (seg(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) count++;
  }
  return count;
}
