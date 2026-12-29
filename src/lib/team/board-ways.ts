/**
 * How the players' ways of one step are drawn: ways that share a corridor run
 * next to each other instead of on top of each other, corners are rounded, and
 * tips that end on one spot stand apart so each can carry its player's number.
 * Only for the picture and for moving tokens; the board keeps the real points.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { RadarConfig } from "@/lib/canvas/radar";
import { wayClocks, type BoardArrow, type BoardItem, type XY } from "./board";

export interface LaidWay {
  /** Evenly spaced along the way, both ends included. */
  points: XY[];
  /** Indices of points on another floor than the one before: the pen is lifted there. */
  cuts: Set<number>;
  /** Share of the way's length at each of the arrow's own points. */
  shares: number[];
  /** The tip has room for a number: the way leads somewhere. */
  far: boolean;
}

/** Distance between two points of a laid way, px. */
const STEP = 6;
/** Room between two ways in one corridor, px between their middles. */
const LANE = 7;
/** Tips closer than this are moved apart, px. */
const TIP_GAP = 17;
/** The last stretch of a way that bends to its moved tip, px. */
const TIP_BEND = 42;
/** A tip this close to its own token gets no number, px. */
const NEAR_TIP = 30;

type Cut = (a: XY, b: XY) => boolean;

/** On Nuke, Train and Vertigo the floors are drawn next to each other: is the line from a to b a change of floor? */
export function floorCut(config: Pick<RadarConfig, "lower"> | null): Cut {
  const box = config?.lower?.box;
  if (!box) return () => false;
  const below = ([x, y]: XY) => x * 1024 >= box.x - 8 && x * 1024 <= box.x + box.w + 8 && y * 1024 >= box.y - 8 && y * 1024 <= box.y + box.h + 8;
  return (a, b) => below(a) !== below(b);
}

const len = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The way cut into even steps, a change of floor counting as no distance. */
function even(points: XY[], cut: Cut, step: number): Pick<LaidWay, "points" | "cuts" | "shares"> {
  const lengths = points.slice(1).map((p, i) => (cut(points[i], p) ? 0 : len(points[i], p)));
  const total = lengths.reduce((a, b) => a + b, 0);
  let sum = 0;
  const shares = [0, ...lengths.map((l) => (sum += l) / (total || 1))];
  const n = Math.max(2, Math.min(260, Math.round(total / step) + 1));
  const out: XY[] = [];
  const cuts = new Set<number>();
  let seg = 0;
  let before = 0;
  for (let k = 0; k < n; k++) {
    const share = k / (n - 1);
    while (seg < lengths.length - 1 && share > shares[seg + 1] + 1e-9) seg++;
    const [a, b] = [points[seg], points[seg + 1]];
    const span = shares[seg + 1] - shares[seg];
    const at = span > 0 ? (share - shares[seg]) / span : 1;
    out.push([a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at]);
    if (points.slice(before, seg).some((p, i) => cut(p, points[before + i + 1]))) cuts.add(k);
    before = seg;
  }
  return { points: out, cuts, shares };
}

/** Mean of each value and its neighbours, not across a cut. */
function smooth(values: XY[], cuts: Set<number>, reach: number, ends: boolean): XY[] {
  return values.map((v, i) => {
    if (ends && (i === 0 || i === values.length - 1)) return v;
    let [x, y, n] = [v[0], v[1], 1];
    // The same reach on both sides, or the line creeps towards the longer one.
    let room = Math.min(reach, ends ? Math.min(i, values.length - 1 - i) : reach);
    for (let d = 1; d <= room; d++) if (cuts.has(i - d + 1) || cuts.has(i + d)) room = d - 1;
    for (let d = 1; d <= room; d++)
      for (const p of [values[i - d], values[i + d]]) {
        if (!p) continue;
        x += p[0];
        y += p[1];
        n++;
      }
    return [x / n, y / n];
  });
}

/** Unit vector of the way at a point. */
function heading(points: XY[], cuts: Set<number>, i: number): XY {
  const a = i > 0 && !cuts.has(i) ? points[i - 1] : points[i];
  const b = i < points.length - 1 && !cuts.has(i + 1) ? points[i + 1] : points[i];
  const d = len(a, b);
  return d > 0 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [0, 0];
}

/** Lays the ways of a step out for a radar drawn `size` pixels wide, by the player they belong to. `items` with their tokens already apart. */
export function layWays(items: BoardItem[], { size, ui = 1, cut }: { size: number; ui?: number; cut: Cut }): Map<string, LaidWay> {
  const lane = LANE * ui;
  const ways = items
    .filter((i): i is BoardArrow & { by: string } => i.kind === "arrow" && !!i.by)
    .map((w) => {
      const px = w.points.map(([x, y]): XY => [x * size, y * size]);
      const at = even(px, (a, b) => cut([a[0] / size, a[1] / size], [b[0] / size, b[1] / size]), STEP * ui);
      const points = smooth(at.points, at.cuts, 2, true);
      return { by: w.by, ...at, points, dirs: points.map((_, i) => heading(points, at.cuts, i)), shift: points.map((): XY => [0, 0]) };
    });
  type Way = (typeof ways)[number];

  /** Where `b` runs along `a`: for a point of `a` the nearest of `b` that heads the same or the opposite way. */
  const beside = (a: Way, i: number, b: Way) => {
    let best = -1;
    let bestD = lane * 1.6;
    for (let k = 0; k < b.points.length; k++) {
      const d = len(a.points[i], b.points[k]);
      if (d >= bestD || Math.abs(a.dirs[i][0] * b.dirs[k][0] + a.dirs[i][1] * b.dirs[k][1]) < 0.6) continue;
      [best, bestD] = [k, d];
    }
    return best;
  };
  const pairs: Array<{ a: Way; b: Way; near: Array<[number, number]>; side: number }> = [];
  ways.forEach((a, n) =>
    ways.slice(n + 1).forEach((b) => {
      const near = a.points.flatMap((_, i): Array<[number, number]> => {
        const k = beside(a, i, b);
        return k < 0 ? [] : [[i, k]];
      });
      if (near.length < 3) return;
      // Which of the two goes on the left: where it is anyway, for the whole shared stretch, so they never cross to and fro.
      const lean = near.reduce((sum, [i, k]) => sum + across(a, i, b, k), 0) / near.length;
      pairs.push({ a, b, near, side: Math.abs(lean) < 0.05 ? 1 : Math.sign(lean) });
    })
  );
  for (let round = 0; round < 14 && pairs.length > 0; round++) {
    for (const { a, b, near, side } of pairs)
      for (const [i, k] of near) {
        const missing = lane - (across(a, i, b, k) + dot(minus(a.shift[i], b.shift[k]), normal(a.dirs[i]))) * side;
        if (missing <= 0) continue;
        const push = (missing / 2) * side * 0.6;
        const n = normal(a.dirs[i]);
        a.shift[i] = [a.shift[i][0] + n[0] * push, a.shift[i][1] + n[1] * push];
        b.shift[k] = [b.shift[k][0] - n[0] * push, b.shift[k][1] - n[1] * push];
      }
    for (const w of ways) w.shift = smooth(w.shift, w.cuts, 3, false);
  }
  for (const w of ways) {
    const edge = (3 * lane) / (STEP * ui);
    w.points = w.points.map((p, i) => {
      // It still starts at its player.
      const k = Math.min(1, i / edge);
      return [p[0] + w.shift[i][0] * k, p[1] + w.shift[i][1] * k];
    });
  }

  const tips = apart(ways.map((w) => w.points[w.points.length - 1]), TIP_GAP * ui);
  return new Map(
    ways.map((w, n) => {
      const last = w.points.length - 1;
      const [dx, dy] = minus(tips[n], w.points[last]);
      const bend = Math.min(last, Math.round(TIP_BEND / STEP));
      const points = w.points.map(([x, y], i): XY => {
        const k = Math.max(0, 1 - (last - i) / Math.max(1, bend)) ** 2;
        return [(x + dx * k) / size, (y + dy * k) / size];
      });
      return [w.by, { points, cuts: w.cuts, shares: w.shares, far: len(w.points[0], w.points[last]) > NEAR_TIP * ui }];
    })
  );
}

const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1];
const minus = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const normal = ([x, y]: XY): XY => [-y, x];
/** How far `a` is to one side of `b`, across the way they run. */
const across = (a: { points: XY[]; dirs: XY[] }, i: number, b: { points: XY[] }, k: number) => dot(minus(a.points[i], b.points[k]), normal(a.dirs[i]));

/** Points moved apart just enough to be `gap` from each other. */
function apart(points: XY[], gap: number): XY[] {
  const out = points.map((p): XY => [...p]);
  for (let round = 0; round < 20; round++) {
    let busy = false;
    out.forEach((a, i) =>
      out.slice(i + 1).forEach((b, j) => {
        const d = len(a, b);
        if (d >= gap * 0.98) return;
        const turn = (i + j) * 2.4;
        const [ux, uy] = d > gap * 0.05 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [Math.cos(turn), Math.sin(turn)];
        const push = (gap - d) / 2;
        a[0] -= ux * push;
        a[1] -= uy * push;
        b[0] += ux * push;
        b[1] += uy * push;
        busy = true;
      })
    );
    if (!busy) break;
  }
  return out;
}

/** The point at a share of a laid way. */
export function onWay(way: LaidWay, share: number): XY {
  const at = Math.min(1, Math.max(0, share)) * (way.points.length - 1);
  const i = Math.floor(at);
  const [a, b] = [way.points[i], way.points[i + 1]];
  if (!b || way.cuts.has(i + 1)) return a;
  return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
}

/** How much of a played way is behind the player at `clock`; null for a way without clocks. */
export function shareAt(arrow: BoardArrow, way: Pick<LaidWay, "shares">, clock: number): number | null {
  const clocks = wayClocks(arrow);
  if (!clocks) return null;
  let i = 0;
  while (i < clocks.length - 1 && clocks[i + 1] >= clock) i++;
  if (i >= clocks.length - 1) return 1;
  if (clocks[i] <= clock) return way.shares[i];
  const k = (clocks[i] - clock) / (clocks[i] - clocks[i + 1]);
  return way.shares[i] + (way.shares[i + 1] - way.shares[i]) * k;
}

/** The last part of a step this long is what it leads to. */
const RECENT_S = 20;
/** Shares of the ways of a step (from `from` to `to` on the clock) that were already behind the players in its last `RECENT_S`; nothing for a short step. */
export function earlyShares(items: BoardItem[], ways: Map<string, LaidWay>, window: { from: number; to: number } | null): Map<string, number> {
  if (!window || window.from - window.to < RECENT_S * 1.5) return new Map();
  return new Map(
    items.flatMap((i): Array<[string, number]> => {
      if (i.kind !== "arrow" || !i.by) return [];
      const way = ways.get(i.by);
      const share = way && shareAt(i, way, window.to + RECENT_S);
      // Somebody who got there early still has a way to be seen.
      return share && share < 0.97 ? [[i.by, share]] : [];
    })
  );
}
