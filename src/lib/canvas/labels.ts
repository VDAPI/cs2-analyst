/**
 * Where player labels go: never on each other, never on a token, and steady
 * while everybody moves. Pure geometry in CSS pixels, covered by
 * `scripts/test-scene.ts`.
 *
 * A label keeps its spot (one of 16 directions around its player, on a ring)
 * for as long as that spot is free. A new spot is picked to stay free for the
 * next two seconds too, since a replay knows the future.
 */
import { Springs, type Circle, type Point } from "./spread";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelItem extends Point {
  id: string;
  /** Radius of the token at (x, y). */
  r: number;
  /** Label size. */
  w: number;
  h: number;
}

export interface LabelInput {
  items: LabelItem[];
  /** Picks its spot first (the selected player). */
  first?: string | null;
  /** Other things a label must not cover: bodies, the bomb, timers. */
  blocks: Circle[];
  /** Things better left uncovered: smokes, fires. */
  soft: Circle[];
  view: Rect;
  /** Where the tokens will be in the next moments, nearest first. Called only when a label looks for a spot. */
  future?: () => Array<Map<string, Point>>;
}

interface Slot {
  dir: number;
  ring: number;
  /** Seconds since it was taken. */
  age: number;
  /** The spot left for this one: going straight back would read as a flicker. */
  left: { dir: number; ring: number } | null;
  /** Seconds a clearly better spot has been free. */
  better: number;
  /** Seconds to the next look for a better spot. */
  check: number;
}

interface Candidate extends Rect {
  dir: number;
  ring: number;
  cost: number;
}

const DIRS = Array.from({ length: 16 }, (_, k) => ({ dx: Math.cos((k / 16) * 2 * Math.PI), dy: Math.sin((k / 16) * 2 * Math.PI) }));
/** Straight above or below reads best, then the sides. */
const DIR_COST = DIRS.map((_, k) => (k === 12 || k === 4 ? 0 : k % 4 === 0 ? 1 : 3));
const RINGS = 14;
const RING_PX = 9;
/** Free space between two labels, and between a label and its token. */
const GAP = 2;
/** Extra room around a token when picking a spot, given up before the label moves away. */
const TOKEN_MARGIN = 3;
const CHECK_S = 0.25;
const BETTER_FOR_S = 1;
/** A better spot must be this much cheaper to be worth a move. */
const BETTER_BY = 25;
/** A label nearer to somebody else reads as theirs. */
const WRONG_OWNER = 30;

export function overlaps(a: Rect, b: Rect, slack = 0): boolean {
  return a.x < b.x + b.w - slack && a.x + a.w > b.x + slack && a.y < b.y + b.h - slack && a.y + a.h > b.y + slack;
}

const boxOf = (p: Point, r: number): Rect => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });

/** From a point to the nearest edge of a box. */
const distance = (p: Point, b: Rect) =>
  Math.hypot(p.x - Math.max(b.x, Math.min(p.x, b.x + b.w)), p.y - Math.max(b.y, Math.min(p.y, b.y + b.h)));

function rectAt(i: LabelItem, dir: number, ring: number): Rect {
  const { dx, dy } = DIRS[dir];
  const edge = Math.min(i.w / 2 / Math.max(0.001, Math.abs(dx)), i.h / 2 / Math.max(0.001, Math.abs(dy)));
  const d = i.r + TOKEN_MARGIN + 1 + ring * RING_PX + edge;
  return { x: i.x + dx * d - i.w / 2, y: i.y + dy * d - i.h / 2, w: i.w, h: i.h };
}

export class LabelLayout {
  private slots = new Map<string, Slot>();
  private springs = new Springs();
  /** Spots given up so far, for the flicker test. */
  moves = 0;

  reset() {
    this.slots.clear();
    this.springs.clear();
  }

  /** `dt`: seconds since the last call, 0 when paused. Labels with no free spot are left out. */
  place(input: LabelInput, dt: number): Map<string, Rect> {
    const { items, blocks, soft, view } = input;
    const tokens = items.map((i) => boxOf(i, i.r + TOKEN_MARGIN));
    const walls = blocks.map((b) => boxOf(b, b.r));
    const fog = soft.map((b) => boxOf(b, b.r));
    const byId = new Map(items.map((i) => [i.id, i]));
    /** Spots taken in this call, by player. */
    const taken = new Map<string, Rect>();
    let future: Array<{ at: Map<string, Point>; boxes: Array<Rect & { id: string }> }> | null = null;

    const ahead = () => {
      future ??= (input.future?.() ?? []).map((at) => ({
        at,
        boxes: [...at].flatMap(([id, p]) => {
          const i = byId.get(id);
          return i ? [{ id, ...boxOf(p, i.r + TOKEN_MARGIN) }] : [];
        }),
      }));
      return future;
    };

    const free = (q: Rect, id: string, tokenSlack: number): boolean => {
      const edge = tokenSlack > 0 ? 0 : GAP;
      if (q.x < view.x + edge || q.y < view.y + edge || q.x + q.w > view.x + view.w - edge || q.y + q.h > view.y + view.h - edge) return false;
      const wide = tokenSlack > 0 ? q : { x: q.x - GAP, y: q.y - GAP, w: q.w + 2 * GAP, h: q.h + 2 * GAP };
      for (const [other, r] of taken) if (other !== id && overlaps(wide, r)) return false;
      return !tokens.some((t) => overlaps(q, t, tokenSlack)) && !walls.some((t) => overlaps(q, t, Math.min(tokenSlack, TOKEN_MARGIN)));
    };

    const costOf = (q: Rect, dir: number, ring: number, i: LabelItem): number => {
      let cost = ring * RING_PX + DIR_COST[dir];
      if (fog.some((f) => overlaps(q, f))) cost += 10;
      const own = distance(i, q) - i.r;
      if (items.some((o) => o !== i && distance(o, q) - o.r < own - 1)) cost += WRONG_OWNER;
      ahead().forEach((f, n) => {
        const p = f.at.get(i.id);
        if (!p) return;
        const weight = 12 - n;
        const z = { x: q.x + p.x - i.x, y: q.y + p.y - i.y, w: q.w, h: q.h };
        if (f.boxes.some((b) => b.id !== i.id && overlaps(z, b)) || walls.some((b) => overlaps(z, b))) cost += weight;
        for (const [id, r] of taken) {
          const o = byId.get(id);
          const m = f.at.get(id);
          if (id === i.id || !o || !m || !overlaps(z, { x: r.x + m.x - o.x, y: r.y + m.y - o.y, w: r.w, h: r.h })) continue;
          cost += weight;
          break;
        }
      });
      return cost;
    };

    const best = (i: LabelItem): Candidate | null => {
      const slot = this.slots.get(i.id);
      const was = slot && rectAt(i, slot.dir, slot.ring);
      let found: Candidate | null = null;
      for (let ring = 0; ring < RINGS; ring++) {
        if (found && ring * RING_PX > found.cost) break;
        for (let dir = 0; dir < DIRS.length; dir++) {
          const q = rectAt(i, dir, ring);
          if (!free(q, i.id, 0)) continue;
          // A short move beats a long one across the map.
          let cost = costOf(q, dir, ring, i) + (was ? Math.hypot(q.x - was.x, q.y - was.y) * 0.12 : 0);
          if (slot?.left && slot.age < 1 && Math.abs(slot.left.ring - ring) <= 1 && slot.left.dir === dir) cost += BETTER_BY;
          if (!found || cost < found.cost) found = { ...q, dir, ring, cost };
        }
      }
      return found;
    };

    const take = (i: LabelItem, q: Candidate) => {
      const left = this.slots.get(i.id) ?? null;
      if (left) this.moves++;
      taken.set(i.id, q);
      this.slots.set(i.id, { dir: q.dir, ring: q.ring, left: left && { dir: left.dir, ring: left.ring }, age: 0, better: 0, check: CHECK_S });
    };

    for (const id of this.slots.keys()) if (!byId.has(id)) this.slots.delete(id);
    this.springs.keep(new Set(byId.keys()));

    const crowd = (i: LabelItem) => items.reduce((n, j) => n + (j !== i && Math.hypot(i.x - j.x, i.y - j.y) < 90 ? 1 : 0), 0);
    const order = [...items].sort((a, b) => Number(b.id === input.first) - Number(a.id === input.first) || (a.id < b.id ? -1 : 1));

    // 1. Everybody whose spot is still free stays.
    const open: LabelItem[] = [];
    for (const i of order) {
      const slot = this.slots.get(i.id);
      const q = slot && rectAt(i, slot.dir, slot.ring);
      // Just after a move the spot is held a little harder, so two labels never swap back and forth.
      if (slot && q && free(q, i.id, slot.age < 1 ? TOKEN_MARGIN + 3 : TOKEN_MARGIN)) {
        slot.age += dt;
        taken.set(i.id, q);
      } else open.push(i);
    }
    // 2. The rest pick the cheapest free spot, the most crowded first.
    open.sort((a, b) => Number(b.id === input.first) - Number(a.id === input.first) || crowd(b) - crowd(a) || (a.id < b.id ? -1 : 1));
    for (const i of open) {
      const q = best(i);
      if (q) take(i, q);
      else this.slots.delete(i.id);
    }
    // 3. A label pushed far away comes back once a better spot has stayed free for a while.
    if (dt > 0) {
      for (const i of order) {
        const slot = this.slots.get(i.id);
        const now = taken.get(i.id);
        if (!slot || !now || slot.age === 0 || (slot.check -= dt) > 0) continue;
        slot.check += CHECK_S;
        if (slot.ring === 0 && DIR_COST[slot.dir] <= 1) continue;
        const q = best(i);
        if (!q || q.cost + BETTER_BY >= costOf(now, slot.dir, slot.ring, i)) slot.better = 0;
        else if ((slot.better += CHECK_S) >= BETTER_FOR_S) take(i, q);
      }
    }
    return this.glide(items, taken, tokens, dt);
  }

  /**
   * Slides labels to their spots, held relative to the player so they never
   * lag behind. A label about to slide over another label or a token hops past
   * it: the way there may be busy even though both ends are free.
   */
  private glide(items: LabelItem[], targets: Map<string, Rect>, tokens: Rect[], dt: number): Map<string, Rect> {
    const out = new Map<string, Rect>();
    const moving: Array<{ i: LabelItem; index: number; to: Rect; from: Rect }> = [];
    items.forEach((i, index) => {
      const to = targets.get(i.id);
      if (!to) return;
      const cx = i.x - to.w / 2;
      const cy = i.y - to.h / 2;
      const e = this.springs.to(i.id, to.x - cx, to.y - cy, dt);
      const from = { x: cx + e.x, y: cy + e.y, w: to.w, h: to.h };
      if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) < 0.5) out.set(i.id, to);
      else moving.push({ i, index, to, from });
    });
    for (const { i, index, to, from } of moving) {
      let at: Rect | null = null;
      for (let step = 0; step <= 8 && !at; step++) {
        const t = step / 8;
        const q = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, w: to.w, h: to.h };
        const clear =
          ![...out.values()].some((r) => overlaps(q, r)) &&
          (t === 1 || !tokens.some((b, n) => n !== index && overlaps(q, b, TOKEN_MARGIN)));
        if (clear) at = q;
      }
      // Another label is still sliding across our spot: everybody lands now.
      if (!at) {
        for (const j of items) {
          const r = targets.get(j.id);
          if (r) this.springs.set(j.id, r.x + r.w / 2 - j.x, r.y + r.h / 2 - j.y);
        }
        return targets;
      }
      this.springs.set(i.id, at.x + at.w / 2 - i.x, at.y + at.h / 2 - i.y);
      out.set(i.id, at);
    }
    return out;
  }
}

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** `text` cut with "…" to `max` as `measure` counts it; an emoji is never cut in half. */
export function ellipsize(text: string, max: number, measure: (s: string) => number): string {
  if (measure(text) <= max) return text;
  const chars = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join("").trimEnd()}…`;
}
