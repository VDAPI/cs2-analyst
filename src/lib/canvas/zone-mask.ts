/**
 * Painting a callout zone (/callouts): the brush and the eraser work on a
 * raster mask, a stored zone is one polygon of 3–64 corners. This module goes
 * both ways: polygon → mask, brush stamps on the mask, mask → polygon.
 *
 * The grid is a square of N×N cells in tool-canvas pixels (N = 1024): cell
 * (x, y) covers [x, x+1) × [y, y+1). Pure module, covered by
 * `npm run test:callouts`.
 */
export type Pt = [number, number];

/** N×N cells, 1 = painted. */
export interface Mask {
  n: number;
  data: Uint8Array;
}

/** Corners the zones API accepts. */
export const MAX_CORNERS = 64;
/** How far the outline may move when corners are dropped, in cells. */
const SIMPLIFY_EPS = 1.5;
/** A piece smaller than this (in cells) is a slip of the hand, not a zone. */
export const MIN_ZONE_CELLS = 40;

export const emptyMask = (n: number): Mask => ({ n, data: new Uint8Array(n * n) });
export const cloneMask = (m: Mask): Mask => ({ n: m.n, data: m.data.slice() });

export function maskArea(m: Mask): number {
  let a = 0;
  for (let i = 0; i < m.data.length; i++) a += m.data[i];
  return a;
}

/** Fill a polygon (even-odd, cell centres) and call `set` for every cell inside. */
export function eachCellIn(pts: Pt[], n: number, set: (index: number) => void) {
  if (pts.length < 3) return;
  const ys = pts.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(n - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > cy !== yj > cy) xs.push(((xj - xi) * (cy - yi)) / (yj - yi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5));
      const to = Math.min(n - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
      for (let x = from; x <= to; x++) set(y * n + x);
    }
  }
}

export function polygonMask(pts: Pt[], n: number): Mask {
  const m = emptyMask(n);
  eachCellIn(pts, n, (i) => (m.data[i] = 1));
  return m;
}

/**
 * One round brush stamp. `floor` keeps the paint inside the walls: only cells
 * reachable from the brush centre without leaving the brush or the floor are
 * painted, so a wide brush doesn't leak into the room behind a wall. The
 * eraser (`value` 0) ignores the floor.
 */
export function stamp(m: Mask, cx: number, cy: number, r: number, value: 0 | 1, floor?: Mask | null) {
  const { n, data } = m;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(n - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(n - 1, Math.ceil(cy + r));
  if (x1 < x0 || y1 < y0) return;
  const inDisc = (x: number, y: number) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r;
  if (!floor || value === 0) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inDisc(x, y)) data[y * n + x] = value;
    return;
  }
  // Start from the floor cell nearest the centre (the finger may be on a wall).
  let start = -1;
  let best = Infinity;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!floor.data[y * n + x] || !inDisc(x, y)) continue;
      const d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
      if (d < best) {
        best = d;
        start = y * n + x;
      }
    }
  if (start < 0) return;
  const w = x1 - x0 + 1;
  const seen = new Uint8Array(w * (y1 - y0 + 1));
  const stack = [start];
  seen[(Math.floor(start / n) - y0) * w + (start % n) - x0] = 1;
  while (stack.length > 0) {
    const i = stack.pop()!;
    data[i] = 1;
    const x = i % n;
    const y = (i - x) / n;
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      const s = (ny - y0) * w + nx - x0;
      if (seen[s] || !floor.data[ny * n + nx] || !inDisc(nx, ny)) continue;
      seen[s] = 1;
      stack.push(ny * n + nx);
    }
  }
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Stamps along a finger move, close enough for a smooth edge. */
export function stampLine(m: Mask, from: Pt, to: Pt, r: number, value: 0 | 1, floor?: Mask | null) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(1, r / 4)));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    stamp(m, from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, r, value, floor);
  }
}

/** Fill gaps smaller than `max` cells: a crate or a pillar is part of the place around it, not a wall. */
export function fillSmallGaps(m: Mask, max: number): Mask {
  const { n } = m;
  const data = m.data.slice();
  const seen = new Uint8Array(n * n);
  const gap: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (m.data[i] || seen[i]) continue;
    gap.length = 0;
    gap.push(i);
    seen[i] = 1;
    for (let q = 0; q < gap.length; q++) {
      const j = gap[q];
      const x = j % n;
      for (const k of [x > 0 ? j - 1 : -1, x < n - 1 ? j + 1 : -1, j - n, j + n]) {
        if (k < 0 || k >= data.length || m.data[k] || seen[k]) continue;
        seen[k] = 1;
        gap.push(k);
      }
    }
    if (gap.length <= max) for (const j of gap) data[j] = 1;
  }
  return { n, data };
}

/**
 * Fill slits the brush went over but the walls cut out (a thin wall stub, a
 * railing): unpainted cells of `reach` with paint on both sides at most `width`
 * apart. Without it every such stub becomes a spike in the outline.
 */
export function fillSlits(m: Mask, reach: Mask, width = 8) {
  const { n } = m;
  const from = m.data.slice();
  const steps = [1, n, n + 1, n - 1];
  const distance = (i: number, step: number) => {
    for (let d = 1; d <= width; d++) if (from[i + d * step] === 1) return d;
    return Infinity;
  };
  for (let y = width; y < n - width; y++)
    for (let x = width; x < n - width; x++) {
      const i = y * n + x;
      if (reach.data[i] && !from[i] && steps.some((s) => distance(i, s) + distance(i, -s) <= width + 1)) m.data[i] = 1;
    }
}

/**
 * Without whiskers: strips up to 2r cells wide go (a sliver along a wall gives
 * a dozen corners on top of each other). The mask itself when little would be left.
 */
export function withoutWhiskers(m: Mask, r: number): Mask {
  const { n } = m;
  const w = 2 * r + 1;
  /** Along rows, then columns: 1 where the window holds at least `need` cells. */
  const pass = (src: Uint8Array, need: number, step: number, line: number) => {
    const out = new Uint8Array(n * n);
    for (let l = 0; l < n; l++) {
      let sum = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) sum += src[l * line + (i + r) * step];
        if (i - r - 1 >= 0) sum -= src[l * line + (i - r - 1) * step];
        if (i >= 0 && sum >= need) out[l * line + i * step] = 1;
      }
    }
    return out;
  };
  const both = (src: Uint8Array, need: number) => pass(pass(src, need, 1, n), need, n, 1);
  const out = { n, data: both(both(m.data, w), 1) };
  return maskArea(out) > maskArea(m) * 0.7 ? out : m;
}

/** The biggest connected piece (4 neighbours), and how many cells of other pieces were left out. */
export function largestPiece(m: Mask): { mask: Mask; area: number; dropped: number } {
  const { n, data } = m;
  const label = new Int32Array(n * n);
  const queue: number[] = [];
  let bestLabel = 0;
  let bestArea = 0;
  let total = 0;
  let next = 0;
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || label[i]) continue;
    next++;
    queue.length = 0;
    queue.push(i);
    label[i] = next;
    for (let q = 0; q < queue.length; q++) {
      const j = queue[q];
      const x = j % n;
      for (const i of [x > 0 ? j - 1 : -1, x < n - 1 ? j + 1 : -1, j - n, j + n]) {
        if (i < 0 || i >= data.length || !data[i] || label[i]) continue;
        label[i] = next;
        queue.push(i);
      }
    }
    total += queue.length;
    if (queue.length > bestArea) {
      bestArea = queue.length;
      bestLabel = next;
    }
  }
  const out = emptyMask(n);
  if (bestLabel) for (let i = 0; i < label.length; i++) if (label[i] === bestLabel) out.data[i] = 1;
  return { mask: out, area: bestArea, dropped: total - bestArea };
}

/** Outer outline of a connected mask, one point per cell corner, clockwise on screen. Holes are ignored. */
export function traceOutline(m: Mask): Pt[] {
  const { n, data } = m;
  const start = data.indexOf(1);
  if (start < 0) return [];
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && data[y * n + x] === 1;
  // Walk cell edges with the inside on the right; dir 0 = east, 1 = south, 2 = west, 3 = north.
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  // Cells ahead of a corner, relative to it: [right, left] per direction.
  const AHEAD: Array<[Pt, Pt]> = [
    [[0, 0], [0, -1]],
    [[-1, 0], [0, 0]],
    [[-1, -1], [-1, 0]],
    [[0, -1], [-1, -1]],
  ];
  const sx = start % n;
  const sy = (start - sx) / n;
  let x = sx;
  let y = sy;
  let dir = 0;
  const out: Pt[] = [];
  const limit = 4 * n * n;
  do {
    out.push([x, y]);
    x += DX[dir];
    y += DY[dir];
    const [r, l] = AHEAD[dir];
    if (!on(x + r[0], y + r[1])) dir = (dir + 1) % 4;
    else if (on(x + l[0], y + l[1])) dir = (dir + 3) % 4;
  } while ((x !== sx || y !== sy || dir !== 0) && out.length < limit);
  return out;
}

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Do segments ab and cd cross at an inner point of both? */
export function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0;
}

/** No two edges of the polygon cross. */
export function isSimple(pts: Pt[]): boolean {
  const k = pts.length;
  for (let i = 0; i < k; i++)
    for (let j = i + 2; j < k; j++) {
      if (i === 0 && j === k - 1) continue;
      if (crosses(pts[i], pts[(i + 1) % k], pts[j], pts[(j + 1) % k])) return false;
    }
  return true;
}

/** A corner of the result; `prior` = index of the old corner it is, or -1 for a new one. */
export interface Corner {
  p: Pt;
  prior: number;
}

export const segmentDistance = (p: Pt, a: Pt, b: Pt) => {
  const len = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  if (len === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len));
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
};

/** Ramer–Douglas–Peucker on an open chain; both ends stay. */
function rdp(chain: Corner[], eps: number, out: Corner[]) {
  const stack: Array<[number, number]> = [[0, chain.length - 1]];
  const keep = new Uint8Array(chain.length);
  keep[0] = keep[chain.length - 1] = 1;
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    let far = -1;
    let max = eps;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(chain[i].p, chain[a].p, chain[b].p);
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  for (let i = 0; i < chain.length - 1; i++) if (keep[i]) out.push(chain[i]);
}

/**
 * A traced outline as at most `max` corners. Old corners that still lie on the
 * outline come back with their exact coordinates, so painting on one side of a
 * zone never moves the other side.
 */
export function simplifyOutline(ring: Pt[], prior: Pt[] = [], eps = SIMPLIFY_EPS, max = MAX_CORNERS): Corner[] {
  if (ring.length < 4) return ring.map((p) => ({ p, prior: -1 }));
  const line: Corner[] = ring.map((p) => ({ p, prior: -1 }));
  prior.forEach((q, k) => {
    let at = -1;
    let best = SIMPLIFY_EPS;
    for (let i = 0; i < ring.length; i++) {
      const d = Math.hypot(ring[i][0] - q[0], ring[i][1] - q[1]);
      if (d < best && line[i].prior < 0) {
        best = d;
        at = i;
      }
    }
    if (at >= 0) line[at] = { p: q, prior: k };
  });
  let anchors = line.flatMap((c, i) => (c.prior >= 0 ? [i] : []));
  if (anchors.length < 2) {
    // Nothing to hold on to: the point farthest from the first one splits the ring.
    const first = anchors[0] ?? 0;
    let far = first;
    let best = -1;
    line.forEach((c, i) => {
      const d = Math.hypot(c.p[0] - line[first].p[0], c.p[1] - line[first].p[1]);
      if (d > best) {
        best = d;
        far = i;
      }
    });
    anchors = [first, far].sort((a, b) => a - b);
  }
  let out: Corner[] = [];
  anchors.forEach((a, i) => {
    const b = anchors[(i + 1) % anchors.length];
    const chain = b > a ? line.slice(a, b + 1) : [...line.slice(a), ...line.slice(0, b + 1)];
    rdp(chain, eps, out);
  });

  // Over the limit: drop the corner that changes the least, without making edges cross.
  while (out.length > max) {
    const order = out
      .map((c, i) => ({ i, a: Math.abs(cross(out[(i + out.length - 1) % out.length].p, c.p, out[(i + 1) % out.length].p)) }))
      .sort((p, q) => p.a - q.a);
    const pick =
      order.find(({ i }) => {
        const k = out.length;
        const a = out[(i + k - 1) % k].p;
        const b = out[(i + 1) % k].p;
        return !out.some((c, j) => j !== i && (j + 1) % k !== i && crosses(a, b, c.p, out[(j + 1) % k].p));
      }) ?? order[0];
    out = out.filter((_, i) => i !== pick.i);
  }
  return out;
}

/**
 * The zone a painted mask means: its biggest piece without holes, as corners.
 * Null when nothing worth a zone is left. `dropped` = cells of other pieces.
 * `radius` = the brush that made it: a wide brush leaves fewer corners, so they
 * stay far enough apart to grab.
 */
export function maskToPolygon(m: Mask, prior: Pt[] = [], radius = 0): { corners: Corner[]; dropped: number } | null {
  const piece = largestPiece(m);
  if (piece.area < MIN_ZONE_CELLS) return null;
  const ring = traceOutline(piece.mask);
  for (const eps of [Math.min(3, Math.max(SIMPLIFY_EPS, radius * 0.12)), 1, 0.5]) {
    const corners = simplifyOutline(ring, prior, eps);
    if (corners.length >= 3 && isSimple(corners.map((c) => c.p))) return { corners, dropped: piece.dropped };
  }
  const corners = simplifyOutline(ring, prior);
  return corners.length >= 3 ? { corners, dropped: piece.dropped } : null;
}

/** Index of the corner under a point, or of the edge middle under it (nearest wins, corners first). */
export function handleAt(pts: Pt[], x: number, y: number, radius: number): { kind: "corner" | "edge"; index: number } | null {
  const nearest = (list: Pt[]) => {
    let index = -1;
    let best = radius;
    list.forEach((p, i) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d <= best) {
        best = d;
        index = i;
      }
    });
    return { index, best };
  };
  const corner = nearest(pts);
  const edge = nearest(pts.map((p, i) => midpoint(p, pts[(i + 1) % pts.length])));
  // The middle dot of a short edge sits between two corners: a clearly closer dot still wins.
  if (corner.index >= 0 && (edge.index < 0 || corner.best <= edge.best + radius * 0.25)) return { kind: "corner", index: corner.index };
  return edge.index >= 0 ? { kind: "edge", index: edge.index } : null;
}

export const midpoint = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Where a polygon's name fits best: the inner point farthest from its edges, near the middle. */
export function labelPoint(pts: Pt[]): Pt {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const middle: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
  const inside = ([x, y]: Pt) => {
    let odd = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
      if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) odd = !odd;
    return odd;
  };
  let best = middle;
  let score = -Infinity;
  const N = 14;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const p: Pt = [x0 + ((i + 0.5) / (N + 1)) * (x1 - x0), y0 + ((j + 0.5) / (N + 1)) * (y1 - y0)];
      if (!inside(p)) continue;
      const room = Math.min(...pts.map((a, k) => segmentDistance(p, a, pts[(k + 1) % pts.length])));
      const v = room - 0.25 * Math.hypot(p[0] - middle[0], p[1] - middle[1]);
      if (v > score) {
        score = v;
        best = p;
      }
    }
  return best;
}
