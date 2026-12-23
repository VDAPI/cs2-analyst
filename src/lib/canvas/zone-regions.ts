/**
 * What /callouts draws: which name owns every spot of the radar. The game's
 * callouts are samples on a 128-unit grid, so they are smoothed and cut to the
 * floor; the drawn zones go on top, the smallest last, the same order the
 * analysis uses (`withZones`). Outlines and label places come from that
 * raster. Pure module (no DOM), covered by `npm run test:callouts`.
 */
import { eachCellIn, type Mask, type Pt } from "./zone-mask";

/** Owner of every cell of an n×n raster; -1 = no name. */
export interface Regions {
  n: number;
  own: Int16Array;
}

export interface GameCell {
  /** Cell centre, raster coordinates. */
  x: number;
  y: number;
  /** Index of the callout. */
  place: number;
  count: number;
}

/** Slivers under this many cells (n = 512) join their neighbour. */
const MIN_REGION = 330;

/** The game's callouts as areas. `cellPx` = side of a 128-unit cell on the raster. */
export function gameRegions(cells: GameCell[], places: number, n: number, cellPx: number, floor: Mask | null): Regions {
  const own = new Int16Array(n * n).fill(-1);
  const best = new Float32Array(n * n);
  const sigma = cellPx * 0.66;
  const r = Math.ceil(cellPx * 1.7);
  const byPlace: GameCell[][] = Array.from({ length: places }, () => []);
  for (const c of cells) byPlace[c.place]?.push(c);
  const field = new Float32Array(n * n);
  byPlace.forEach((list, k) => {
    if (list.length === 0) return;
    field.fill(0);
    for (const c of list) {
      const weight = Math.min(1, 0.35 + c.count / 40);
      const x0 = Math.max(0, Math.floor(c.x - r));
      const x1 = Math.min(n - 1, Math.ceil(c.x + r));
      const y0 = Math.max(0, Math.floor(c.y - r));
      const y1 = Math.min(n - 1, Math.ceil(c.y + r));
      for (let y = y0; y <= y1; y++) {
        const gy = weight * Math.exp(-((y - c.y) ** 2) / (2 * sigma * sigma));
        for (let x = x0; x <= x1; x++) field[y * n + x] += gy * Math.exp(-((x - c.x) ** 2) / (2 * sigma * sigma));
      }
    }
    for (let i = 0; i < own.length; i++) {
      if (field[i] > 0.12 && field[i] > best[i] && (!floor || floor.data[i])) {
        best[i] = field[i];
        own[i] = k;
      }
    }
  });
  // A stray strip of a callout is not a place of its own: give it to the neighbour.
  const min = MIN_REGION * (n / 512) ** 2;
  const seen = new Uint8Array(n * n);
  for (let i = 0; i < own.length; i++) {
    if (own[i] < 0 || seen[i]) continue;
    const { cells: piece, around } = floodPiece(own, n, i, seen);
    const next = [...around.entries()].sort((a, b) => b[1] - a[1])[0];
    if (piece.length < min && next) for (const j of piece) own[j] = next[0];
  }
  return { n, own };
}

function floodPiece(own: Int16Array, n: number, start: number, seen: Uint8Array) {
  const id = own[start];
  const cells = [start];
  const around = new Map<number, number>();
  seen[start] = 1;
  for (let q = 0; q < cells.length; q++) {
    const j = cells[q];
    const x = j % n;
    for (const i of [x > 0 ? j - 1 : -1, x < n - 1 ? j + 1 : -1, j - n, j + n]) {
      if (i < 0 || i >= own.length) continue;
      if (own[i] === id) {
        if (!seen[i]) {
          seen[i] = 1;
          cells.push(i);
        }
      } else if (own[i] >= 0) around.set(own[i], (around.get(own[i]) ?? 0) + 1);
    }
  }
  return { cells, around };
}

/** Drawn zones over the callouts, the last one winning: pass the largest first. */
export function withZoneRegions(base: Regions, zones: Array<{ id: number; polygons: Pt[][] }>, floor: Mask | null): Regions {
  const own = base.own.slice();
  for (const z of zones) for (const p of z.polygons) eachCellIn(p, base.n, (i) => (!floor || floor.data[i]) && (own[i] = z.id));
  return { n: base.n, own };
}

/** Cells of one callout as a mask at `size` cells a side (turning it into a zone). */
export function regionMask(regions: Regions, id: number, size: number): Mask {
  const data = new Uint8Array(size * size);
  const k = regions.n / size;
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y * k) * regions.n;
    for (let x = 0; x < size; x++) if (regions.own[row + Math.floor(x * k)] === id) data[y * size + x] = 1;
  }
  return { n: size, data };
}

const boxCache = new WeakMap<Int16Array, Map<number, Box>>();

/** Cell box [x0, y0, x1, y1] (inclusive) of a group, so a small area doesn't cost a scan of the whole raster. */
function groupBox({ n, own }: Regions, group: ReadonlySet<number>): Box | null {
  let boxes = boxCache.get(own);
  if (!boxes) {
    boxes = new Map();
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const id = own[y * n + x];
        if (id < 0) continue;
        const b = boxes.get(id);
        if (!b) boxes.set(id, [x, y, x, y]);
        else {
          if (x < b[0]) b[0] = x;
          if (x > b[2]) b[2] = x;
          b[3] = y;
        }
      }
    boxCache.set(own, boxes);
  }
  let out: Box | null = null;
  for (const id of group) {
    const b = boxes.get(id);
    if (!b) continue;
    out = out ? [Math.min(out[0], b[0]), Math.min(out[1], b[1]), Math.max(out[2], b[2]), Math.max(out[3], b[3])] : [...b];
  }
  return out;
}

/** Outlines of a group of owners, smoothed (walls less than open borders), raster coordinates. */
export function groupLoops(regions: Regions, group: ReadonlySet<number>, floor: Mask | null, minArea = 60): Pt[][] {
  const { n, own } = regions;
  const box = groupBox(regions, group);
  if (!box) return [];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && group.has(own[y * n + x]);
  const wall = ([x, y]: Pt) =>
    !!floor &&
    (x < 1 ||
      y < 1 ||
      x >= n ||
      y >= n ||
      !floor.data[y * n + x] ||
      !floor.data[y * n + x - 1] ||
      !floor.data[(y - 1) * n + x] ||
      !floor.data[(y - 1) * n + x - 1]);
  const edges = new Map<number, number[]>();
  const side = n + 1;
  const add = (x: number, y: number, u: number, v: number) => {
    const k = y * side + x;
    const list = edges.get(k);
    if (list) list.push(v * side + u);
    else edges.set(k, [v * side + u]);
  };
  for (let y = box[1]; y <= box[3]; y++)
    for (let x = box[0]; x <= box[2]; x++) {
      if (own[y * n + x] < 0 || !group.has(own[y * n + x])) continue;
      if (!inside(x, y - 1)) add(x, y, x + 1, y);
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops: Pt[][] = [];
  for (const start of edges.keys()) {
    const loop: Pt[] = [];
    let at = start;
    for (;;) {
      const list = edges.get(at);
      const next = list?.pop();
      if (next == null) break;
      loop.push([at % side, Math.floor(at / side)]);
      at = next;
    }
    if (loop.length < 8 || loopArea(loop) < minArea) continue;
    loops.push(
      loop.map((p, i) => {
        const r = wall(p) ? 1 : 3;
        let x = 0;
        let y = 0;
        for (let j = -r; j <= r; j++) {
          const q = loop[(i + j + loop.length) % loop.length];
          x += q[0];
          y += q[1];
        }
        return [x / (2 * r + 1), y / (2 * r + 1)] as Pt;
      })
    );
  }
  return loops;
}

const loopArea = (l: Pt[]) =>
  Math.abs(l.reduce((s, p, i) => s + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0) / 2);

export interface Anchor {
  x: number;
  y: number;
  /** Size of the piece, in cells. */
  area: number;
}

/** Where a group's label sits: the roomiest spot near the middle of each big piece (biggest first). */
export function groupAnchors(regions: Regions, group: ReadonlySet<number>): Anchor[] {
  const { n, own } = regions;
  const box = groupBox(regions, group);
  if (!box) return [];
  // The group's box with a one-cell empty frame, so neighbours never fall outside.
  const [ox, oy] = [box[0] - 1, box[1] - 1];
  const w = box[2] - box[0] + 3;
  const h = box[3] - box[1] + 3;
  const depth = new Uint16Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (group.has(own[(y + oy) * n + x + ox])) depth[i] = Math.min(depth[i - 1], depth[i - w]) + 1;
    }
  for (let i = w * (h - 1) - 1; i >= w; i--) if (depth[i]) depth[i] = Math.min(depth[i], depth[i + 1] + 1, depth[i + w] + 1);
  const seen = new Uint8Array(w * h);
  const out: Anchor[] = [];
  const k = n / 512;
  for (let i = 0; i < depth.length; i++) {
    if (!depth[i] || seen[i]) continue;
    const cells = [i];
    seen[i] = 1;
    let sx = 0;
    let sy = 0;
    for (let q = 0; q < cells.length; q++) {
      const j = cells[q];
      sx += j % w;
      sy += Math.floor(j / w);
      for (const t of [j - 1, j + 1, j - w, j + w])
        if (depth[t] && !seen[t]) {
          seen[t] = 1;
          cells.push(t);
        }
    }
    const mx = sx / cells.length;
    const my = sy / cells.length;
    let spot = i;
    let best = -Infinity;
    for (const j of cells) {
      const v = Math.min(depth[j], 16 * k) * 2.2 - Math.hypot((j % w) - mx, Math.floor(j / w) - my) * 0.45;
      if (v > best) {
        best = v;
        spot = j;
      }
    }
    if (cells.length > 200 * k * k) out.push({ x: (spot % w) + ox, y: Math.floor(spot / w) + oy, area: cells.length });
  }
  out.sort((a, b) => b.area - a.area);
  return out.filter((p, i) => i === 0 || (p.area > out[0].area * 0.4 && Math.hypot(p.x - out[0].x, p.y - out[0].y) > 75 * k));
}

const nearestCache = new WeakMap<Int16Array, Int16Array>();

/** For every cell the owner whose ground is nearest (its own on an area), -1 when there is none. */
export function nearestOwner({ n, own }: Regions): Int16Array {
  const hit = nearestCache.get(own);
  if (hit) return hit;
  // Two passes over the raster, each cell learning from its neighbours which owned cell is closest.
  const from = new Int32Array(n * n).fill(-1);
  for (let i = 0; i < own.length; i++) if (own[i] >= 0) from[i] = i;
  const far = (i: number, x: number, y: number) => (i < 0 ? Infinity : ((i % n) - x) ** 2 + (Math.floor(i / n) - y) ** 2);
  const pass = (step: 1 | -1) => {
    const start = step === 1 ? 0 : n - 1;
    for (let y = start; y >= 0 && y < n; y += step) {
      const learn = (x: number, dx: number, dy: number) => {
        if (x + dx < 0 || x + dx >= n || y + dy < 0 || y + dy >= n) return;
        const other = from[(y + dy) * n + x + dx];
        if (far(other, x, y) < far(from[y * n + x], x, y)) from[y * n + x] = other;
      };
      for (let x = start; x >= 0 && x < n; x += step) {
        learn(x, -step, 0);
        for (const dx of [-1, 0, 1]) learn(x, dx, -step);
      }
      for (let x = n - 1 - start; x >= 0 && x < n; x -= step) learn(x, step, 0);
    }
  };
  pass(1);
  pass(-1);
  const out = Int16Array.from(from, (i) => (i < 0 ? -1 : own[i]));
  nearestCache.set(own, out);
  return out;
}

export type Box = [number, number, number, number];

export interface LabelRequest<T> {
  item: T;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Must be drawn: takes the least bad spot when every free one is taken. */
  must?: boolean;
  /**
   * Is a point the label's own area? With it the label stays inside: a name
   * next to its zone reads as the neighbour's. One that doesn't fit is left out.
   */
  home?: (x: number, y: number) => boolean;
  /** How much of the text must lie on it, 0–1; 0 = just the middle. */
  share?: number;
  /** Versions of one label (big, small, short) share a key: the first that fits is drawn. */
  once?: string;
  /** Exact middles to try instead of the ones around the point, best first; worked out only when it comes to it. */
  spots?: () => Pt[];
}

export interface PlacedLabel<T> {
  item: T;
  /** Middle of the text. */
  x: number;
  y: number;
  box: Box;
  once?: string;
}

const TRIES: Pt[] = [
  [0, 0], [0, -0.7], [0, 0.7], [0.35, 0], [-0.35, 0], [0, -1.2], [0, 1.2], [0.4, -0.9], [-0.4, -0.9], [0.4, 0.9], [-0.4, 0.9],
];

/** A label with a `home` looks for room this far from its point, nearest first, in pixels. */
const HOME_TRIES: Pt[] = Array.from({ length: 17 * 17 }, (_, i): Pt => [((i % 17) - 8) * 8, (Math.floor(i / 17) - 8) * 7]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/** How much of a label's text must lie on its own area (its middle always does). */
const HOME_SHARE = 0.8;
/** The same for a label that must be drawn. */
const MUST_SHARE = 0.65;

/** Share of a label's text on its own area (0 when the middle is off it), and how far the rest sticks out on one side more than on the other. */
function homeShare(b: Box, home: (x: number, y: number) => boolean): { share: number; lean: number } {
  const [w, h] = [b[2] - b[0], b[3] - b[1]];
  if (!home(b[0] + w / 2, b[1] + h / 2)) return { share: 0, lean: 0 };
  let on = 0;
  let side = 0;
  for (let i = 0; i < 9; i++)
    for (const k of [0.3, 0.7])
      if (home(b[0] + ((i + 0.5) / 9) * w, b[1] + k * h)) {
        on++;
        side += i - 4;
      }
  return { share: on / 18, lean: Math.abs(side) / on };
}

const onHome = (b: Box, home: (x: number, y: number) => boolean, share: number) => {
  const on = homeShare(b, home).share;
  return on > 0 && on >= share;
};

/** For a name longer than its area: the place where it sticks out the least, and evenly on both sides. */
function sticksOut(boxes: Box[], home: (x: number, y: number) => boolean, least: number): Box | undefined {
  let best: { b: Box; share: number; lean: number } | undefined;
  for (const b of boxes) {
    const { share, lean } = homeShare(b, home);
    if (share > 0 && share >= least && (!best || share > best.share || (share === best.share && lean < best.lean - 0.01))) best = { b, share, lean };
  }
  return best?.b;
}

export const overlaps = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * Labels that never cover each other: each tries a few spots around its point
 * (with a `home`, on its own area only) and is left out when none is free (it
 * shows after zooming in). `blocked` =
 * better kept clear (corner handles), `covered` = hidden under buttons.
 */
export function placeLabels<T>(requests: LabelRequest<T>[], width: number, height: number, blocked: Box[] = [], covered: Box[] = []): PlacedLabel<T>[] {
  const taken: Box[] = [...covered];
  const out: PlacedLabel<T>[] = [];
  const done = new Set<string>();
  for (const q of requests) {
    if (q.once !== undefined && done.has(q.once)) continue;
    if (q.x < 0 || q.y < 0 || q.x > width || q.y > height) continue;
    // Near the edge the label slides in rather than being cut.
    const boxAt = (dx: number, dy: number): Box => {
      const x = Math.min(width - q.w / 2 - 2, Math.max(q.w / 2 + 2, q.x + dx * q.w));
      const y = Math.min(height - q.h / 2 - 2, Math.max(q.h / 2 + 2, q.y + dy * q.h));
      return [x - q.w / 2, y - q.h / 2, x + q.w / 2, y + q.h / 2];
    };
    const { home } = q;
    const free = (b: Box) => !taken.some((t) => overlaps(b, t));
    const open = (b: Box) => free(b) && !blocked.some((t) => overlaps(b, t));
    const middleAt = ([x, y]: Pt): Box => [x - q.w / 2, y - q.h / 2, x + q.w / 2, y + q.h / 2];
    const boxes = q.spots ? q.spots().map(middleAt) : home ? HOME_TRIES.map(([dx, dy]) => boxAt(dx / q.w, dy / q.h)) : TRIES.map(([dx, dy]) => boxAt(dx, dy));
    const box = home
      ? (boxes.find((b) => open(b) && onHome(b, home, q.share ?? HOME_SHARE)) ?? (q.must ? sticksOut(boxes.filter(free), home, Math.min(q.share ?? 1, MUST_SHARE)) : undefined))
      : (boxes.find(open) ?? (q.must ? boxes.find(free) : undefined));
    if (!box) continue;
    taken.push(box);
    if (q.once !== undefined) done.add(q.once);
    out.push({ item: q.item, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, box, once: q.once });
  }
  return out;
}
