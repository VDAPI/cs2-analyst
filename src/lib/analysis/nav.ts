/**
 * Walking distance on the map, learned from how the players themselves moved
 * in the replay frames: 64×64×96 u cells joined wherever a player went from
 * one to the next. There is no map geometry here, so a route only exists
 * where somebody walked in this match. That is enough to tell "next room"
 * from "behind the wall, two corridors away", which a straight line can't.
 *
 * Falls are one-way (nobody climbs back up the drop); neighbouring cells on
 * the same floor are joined even when nobody crossed exactly there, so a
 * match's data has few holes. A learned route can still be longer than the
 * real one, never shorter by more than a cell, so callers treat "no route"
 * and "long route" with care (see `reach` in tactics.ts).
 *
 * Pure module, covered by `npm run test:tactics`.
 */

/** Cell size: horizontal and vertical (a floor of Nuke is ≥ 128 u high). */
const CELL = 64;
const CELL_Z = 96;
/** Faster than this between two frames is a teleport (respawn), not a walk. */
const MAX_WALK = 450;
/** Rising faster than a jump (≈ 300 u/s) is impossible: such a drop can't be walked back. */
const MAX_CLIMB = 320;
/** Frames farther apart than this say nothing about the way in between. */
const MAX_GAP_S = 0.25;
/** Same-floor neighbours differ by at most this in height. */
const STEP = 20;
/** How far a position may be from the nearest visited cell and still use it. */
const SNAP = 160;

interface Vec {
  x: number;
  y: number;
  z: number;
}

export interface NavFrame {
  tick: number;
  players: Array<Vec & { steamId: string; isAlive: boolean }>;
}

const cellKey = (cx: number, cy: number, cz: number) => ((cx + 512) * 1024 + (cy + 512)) * 512 + (cz + 256);
const cellOf = (v: number, size: number) => Math.floor(v / size);

export class NavGrid {
  private index: Map<number, number> | null = null;
  private x: number[] = [];
  private y: number[] = [];
  private z: number[] = [];
  private to: number[][] = [];
  private cost: number[][] = [];

  /** The grid is built on the first question, so passing it around costs nothing. */
  constructor(
    private readonly rounds: ReadonlyArray<{ frames: ReadonlyArray<NavFrame> }>,
    private readonly tickRate: number
  ) {}

  get cells(): number {
    return this.build().size;
  }

  private build(): Map<number, number> {
    if (this.index) return this.index;
    const index = new Map<number, number>();
    this.index = index;
    const { x, y, z, to } = this;
    const cell = (p: Vec): number => {
      const cx = cellOf(p.x, CELL);
      const cy = cellOf(p.y, CELL);
      const key = cellKey(cx, cy, cellOf(p.z, CELL_Z));
      let i = index.get(key);
      if (i === undefined) {
        i = x.length;
        index.set(key, i);
        x.push((cx + 0.5) * CELL);
        y.push((cy + 0.5) * CELL);
        z.push(p.z);
        to.push([]);
        this.cost.push([]);
      }
      return i;
    };
    const join = (a: number, b: number) => {
      if (to[a].includes(b)) return;
      to[a].push(b);
      this.cost[a].push(Math.max(20, Math.hypot(x[a] - x[b], y[a] - y[b])));
    };

    for (const r of this.rounds) {
      const prev = new Map<string, { p: Vec; i: number; tick: number }>();
      for (const f of r.frames) {
        for (const p of f.players) {
          if (!p.isAlive) {
            prev.delete(p.steamId);
            continue;
          }
          const i = cell(p);
          const q = prev.get(p.steamId);
          if (!q) {
            prev.set(p.steamId, { p, i, tick: f.tick });
            continue;
          }
          const dt = (f.tick - q.tick) / this.tickRate;
          if (i !== q.i && dt > 0 && dt <= MAX_GAP_S && Math.hypot(p.x - q.p.x, p.y - q.p.y) <= MAX_WALK * dt) {
            const rise = (p.z - q.p.z) / dt;
            if (rise <= MAX_CLIMB) join(q.i, i);
            if (-rise <= MAX_CLIMB) join(i, q.i);
          }
          q.p = p;
          q.i = i;
          q.tick = f.tick;
        }
      }
    }

    for (const [key, i] of index) {
      const cz = (key % 512) - 256;
      const cy = (Math.floor(key / 512) % 1024) - 512;
      const cx = Math.floor(key / (512 * 1024)) - 512;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const j = index.get(cellKey(cx + dx, cy + dy, cz));
          if (j !== undefined && Math.abs(z[i] - z[j]) < STEP) join(i, j);
        }
      }
    }
    return index;
  }

  private near(p: Vec): number | null {
    const index = this.build();
    const cx = cellOf(p.x, CELL);
    const cy = cellOf(p.y, CELL);
    const cz = cellOf(p.z, CELL_Z);
    const own = index.get(cellKey(cx, cy, cz));
    if (own !== undefined) return own;
    let best: number | null = null;
    let bestDist = SNAP;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const i = index.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (i === undefined) continue;
          const d = Math.hypot(this.x[i] - p.x, this.y[i] - p.y, this.z[i] - p.z);
          if (d < bestDist) {
            bestDist = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  /**
   * Walking distance from `a` to `b` (u): `Infinity` when every way is longer
   * than `limit`, null when the match has no known way between them.
   */
  route(a: Vec, b: Vec, limit: number): number | null {
    const from = this.near(a);
    const goal = this.near(b);
    if (from === null || goal === null) return null;
    const straight = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (from === goal) return straight;
    const best = new Map<number, number>([[from, 0]]);
    // Binary heap of [distance, cell].
    const heap: Array<[number, number]> = [[0, from]];
    const push = (item: [number, number]) => {
      let i = heap.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    while (heap.length > 0) {
      const [d, k] = pop();
      if (d > limit) return Infinity;
      if (k === goal) return Math.max(straight, d);
      if (d > best.get(k)!) continue;
      for (let n = 0; n < this.to[k].length; n++) {
        const next = this.to[k][n];
        const nd = d + this.cost[k][n];
        if (nd < (best.get(next) ?? Infinity)) {
          best.set(next, nd);
          push([nd, next]);
        }
      }
    }
    return null;
  }
}
