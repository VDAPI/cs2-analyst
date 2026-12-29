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

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LabelItem extends Point {
  id: string;
  /** Radius of the token at (x, y). */
  r: number;
  /** Label size. */
  w: number;
  h: number;
  /** Direction of a drawn view cone (radians, y down): the label rather stays out of it. */
  look?: number;
  /** Rather no label than one beside somebody in `others`: the nick of a player who just died. */
  optional?: boolean;
}

export interface LabelInput {
  items: LabelItem[];
  /** Picks its spot first (the selected player). */
  first?: string | null;
  /** Other things a label must not cover: bodies, the bomb, timers. */
  blocks: Circle[];
  /** Marks of somebody without a label here (older bodies): a label right beside one would read as theirs. */
  others?: Circle[];
  /** Things better left uncovered: smokes, fires. */
  soft: Circle[];
  /** Lines that must stay in sight (the shots that killed somebody). */
  lines?: Line[];
  view: Rect;
  /** Where the tokens will be in the next moments, nearest first. Called only when a label looks for a spot. */
  future?: () => Array<Map<string, Point>>;
  /** The `lines` of the same moments. */
  futureLines?: () => Line[][];
}

interface Slot {
  dir: number;
  ring: number;
  /** Seconds since it was taken. */
  age: number;
  /** Spots left within the last second: going straight back would read as a flicker. */
  left: Array<{ dir: number; ring: number }>;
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
/** Average cost of a label below which a new layout needs no second try. */
const GOOD_ENOUGH = 8;
const LAYOUT_TRIES = 8;
const FAR_COST = 40;
const CHECK_S = 0.25;
const BETTER_FOR_S = 2;
/** A better spot must be this much cheaper to be worth a move… */
const BETTER_BY = 60;
/** …but a nick on a line comes back to its player for much less, when the place there costs little: that is, stays free for a while. */
const BACK_BY = 12;
/** Pixels a label may sink into the room around a token before it gives its spot up. */
const HOLD = TOKEN_MARGIN + 2;
const IN_VIEW_CONE = 12;
/** Going back to a spot left less than a second ago reads as a flicker. */
const STRAIGHT_BACK = 100;
/** A label nearer to somebody else reads as theirs. */
const WRONG_OWNER = 30;
/** On top of that for an older body. While playing worth one ring further out, not a jump across the map; a new layout has nothing to jump from. */
const BESIDE_BODY = { fresh: 60, moving: 12 };
/** A line to a player running through somebody else's label, a token, a body or the bomb, over another line. */
const LINE_ON_LABEL = 80;
const LINE_ON_TOKEN = 30;
const LINE_ON_BLOCK = 10;
const LINES_CROSS = 20;
/** Room between a token and its label before a line joins them; next to somebody else's token nearly any room does. */
const LINE_FROM = 6;
const LINE_FROM_IN_CROWD = 2;
/** How deep into the plate a line aims. */
const LINE_INTO = { x: 12, y: 3 };
/** Somebody this close (centre to centre) makes it unclear whose the label is. */
const CROWD_PX = 30;

export function overlaps(a: Rect, b: Rect, slack = 0): boolean {
  return a.x < b.x + b.w - slack && a.x + a.w > b.x + slack && a.y < b.y + b.h - slack && a.y + a.h > b.y + slack;
}

/** Players with somebody else's token right beside theirs. */
export function crowded(items: readonly LabelItem[]): Set<string> {
  return new Set(items.filter((i) => items.some((o) => o !== i && Math.hypot(o.x - i.x, o.y - i.y) < CROWD_PX)).map((i) => i.id));
}

/**
 * The line from a token's edge to its label; null when the label is close
 * enough to do without. It aims at the text: the plate's dark corner can't be
 * told from the map (the plate, drawn later, covers the end).
 */
export function leaderOf(p: Circle, b: Rect, inCrowd = false): Line | null {
  if (distance(p, b) <= p.r + (inCrowd ? LINE_FROM_IN_CROWD : LINE_FROM)) return null;
  const into = { x: Math.min(LINE_INTO.x, b.w / 2), y: Math.min(LINE_INTO.y, b.h / 2) };
  const x2 = Math.max(b.x + into.x, Math.min(p.x, b.x + b.w - into.x));
  const y2 = Math.max(b.y + into.y, Math.min(p.y, b.y + b.h - into.y));
  const d = Math.hypot(x2 - p.x, y2 - p.y);
  return { x1: p.x + ((x2 - p.x) / d) * p.r, y1: p.y + ((y2 - p.y) / d) * p.r, x2, y2 };
}

/** Whether a line runs through a box. */
export function lineHits(l: Line, b: Rect): boolean {
  let from = 0;
  let to = 1;
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const clip = (d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-9) return lo < 0 && hi > 0;
    from = Math.max(from, Math.min(lo / d, hi / d));
    to = Math.min(to, Math.max(lo / d, hi / d));
    return from < to;
  };
  return clip(dx, b.x - l.x1, b.x + b.w - l.x1) && clip(dy, b.y - l.y1, b.y + b.h - l.y1);
}

function linesCross(a: Line, b: Line): boolean {
  const side = (l: Line, x: number, y: number) => (l.x2 - l.x1) * (y - l.y1) - (l.y2 - l.y1) * (x - l.x1);
  return side(a, b.x1, b.y1) * side(a, b.x2, b.y2) < 0 && side(b, a.x1, a.y1) * side(b, a.x2, a.y2) < 0;
}

/** Steps between two directions. */
const turn = (a: number, b: number) => Math.min(Math.abs(a - b), DIRS.length - Math.abs(a - b));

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
    const { items, blocks, soft, view, others = [], lines: shots = [] } = input;
    const tokens = items.map((i) => boxOf(i, i.r + TOKEN_MARGIN));
    const walls = blocks.map((b) => boxOf(b, b.r));
    const fog = soft.map((b) => boxOf(b, b.r));
    const byId = new Map(items.map((i) => [i.id, i]));
    const fresh = this.slots.size === 0;
    /** Spots taken in this call, by player. */
    const taken = new Map<string, Rect>();
    let future: Array<{ at: Map<string, Point>; boxes: Array<Rect & { id: string }>; shots: Line[] }> | null = null;

    const ahead = () => {
      if (future) return future;
      const shotsThen = input.futureLines?.() ?? [];
      future = (input.future?.() ?? []).map((at, n) => ({
        at,
        shots: shotsThen[n] ?? [],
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
      if (shots.some((l) => lineHits(l, q))) return false;
      for (const [other, r] of taken) if (other !== id && overlaps(wide, r)) return false;
      return !tokens.some((t) => overlaps(q, t, tokenSlack)) && !walls.some((t) => overlaps(q, t, Math.min(tokenSlack, TOKEN_MARGIN)));
    };

    /** Lines of the labels placed so far, worked out once per spot. */
    const lines = new Map<string, { of: Rect; line: Line | null }>();
    const lineTo = (id: string, r: Rect): Line | null => {
      let known = lines.get(id);
      const owner = byId.get(id);
      if (!known || known.of !== r) lines.set(id, (known = { of: r, line: owner ? leaderOf(owner, r) : null }));
      return known.line;
    };

    /** What the lines between players and labels cost with this label at `q`. */
    const lineCost = (q: Rect, i: LabelItem): number => {
      const mine = leaderOf(i, q);
      let cost = 0;
      for (const [id, r] of taken) {
        if (id === i.id) continue;
        const theirs = lineTo(id, r);
        if (mine && lineHits(mine, r)) cost += LINE_ON_LABEL;
        if (theirs && lineHits(theirs, q)) cost += LINE_ON_LABEL;
        if (mine && theirs && linesCross(mine, theirs)) cost += LINES_CROSS;
      }
      if (mine) {
        for (const o of items) if (o !== i && lineHits(mine, boxOf(o, o.r * 0.7))) cost += LINE_ON_TOKEN;
        for (const w of walls) if (lineHits(mine, w)) cost += LINE_ON_BLOCK;
      }
      return cost;
    };

    /** Next to the mark of somebody without a label, and nearer to it than to its own player. */
    const besideOther = (q: Rect, i: LabelItem) => others.some((o) => distance(o, q) - o.r < distance(i, q) - i.r - 1);

    /** Stops counting at `enough`. */
    const costOf = (q: Rect, dir: number, ring: number, i: LabelItem, enough = Infinity): number => {
      let cost = ring * RING_PX + DIR_COST[dir];
      if (i.look !== undefined && DIRS[dir].dx * Math.cos(i.look) + DIRS[dir].dy * Math.sin(i.look) > 0.5) cost += IN_VIEW_CONE;
      if (fog.some((f) => overlaps(q, f))) cost += 10;
      const own = distance(i, q) - i.r;
      if (items.some((o) => o !== i && distance(o, q) - o.r < own - 1)) cost += WRONG_OWNER;
      if (besideOther(q, i)) cost += fresh ? BESIDE_BODY.fresh : BESIDE_BODY.moving;
      if (cost < enough) cost += lineCost(q, i);
      if (cost >= enough) return cost;
      ahead().forEach((f, n) => {
        const p = f.at.get(i.id);
        if (!p) return;
        // A new layout is mostly looked at standing still, so there the present counts more.
        const weight = (12 - n) * (fresh ? 0.25 : 1);
        const z = { x: q.x + p.x - i.x, y: q.y + p.y - i.y, w: q.w, h: q.h };
        if (f.boxes.some((b) => b.id !== i.id && overlaps(z, b)) || walls.some((b) => overlaps(z, b)) || f.shots.some((l) => lineHits(l, z))) cost += weight;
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
          let cost: number = costOf(q, dir, ring, i, found?.cost) + (was ? Math.hypot(q.x - was.x, q.y - was.y) * 0.12 : 0);
          if (slot && slot.age < 1 && slot.left.some((l) => Math.abs(l.ring - ring) <= 1 && turn(l.dir, dir) <= 1)) cost += STRAIGHT_BACK;
          if (!found || cost < found.cost) found = { ...q, dir, ring, cost };
        }
      }
      return found && i.optional && besideOther(found, i) ? null : found;
    };

    const take = (i: LabelItem, q: Candidate) => {
      const left = this.slots.get(i.id) ?? null;
      if (left) this.moves++;
      taken.set(i.id, q);
      this.slots.set(i.id, { dir: q.dir, ring: q.ring, left: left ? [{ dir: left.dir, ring: left.ring }, ...(left.age < 1 ? left.left : [])].slice(0, 3) : [], age: 0, better: 0, check: CHECK_S });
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
      if (slot && q && free(q, i.id, slot.age < 1 ? TOKEN_MARGIN + 3 : HOLD)) {
        slot.age += dt;
        taken.set(i.id, q);
      } else open.push(i);
    }
    // 2. The rest pick the cheapest free spot, the most crowded first.
    const firstUp = (a: LabelItem, b: LabelItem) => Number(b.id === input.first) - Number(a.id === input.first);
    open.sort((a, b) => firstUp(a, b) || crowd(b) - crowd(a) || (a.id < b.id ? -1 : 1));
    const settle = (list: LabelItem[]) => {
      for (const i of list) {
        const q = best(i);
        if (q) take(i, q);
        else this.slots.delete(i.id);
      }
    };
    if (fresh) this.layOut(open, firstUp, { taken, best, costOf, settle });
    else settle(open);
    // 3. A label pushed far away comes back once a better spot has stayed free for a while.
    if (dt > 0) {
      for (const i of order) {
        const slot = this.slots.get(i.id);
        const now = taken.get(i.id);
        if (!slot || !now || slot.age === 0 || (slot.check -= dt) > 0) continue;
        slot.check += CHECK_S;
        if (slot.ring === 0 && DIR_COST[slot.dir] <= 1) continue;
        const q = best(i);
        const back = q && q.cost <= BACK_BY && leaderOf(i, now) && !leaderOf(i, q);
        if (!q || q.cost + (back ? BACK_BY : BETTER_BY) >= costOf(now, slot.dir, slot.ring, i)) slot.better = 0;
        else if ((slot.better += CHECK_S) >= BETTER_FOR_S) take(i, q);
      }
    }
    return this.glide(items, taken, tokens, dt);
  }

  /**
   * A new layout (another round, a jump): a still picture is looked at longest,
   * so when labels end up far away or lines run over nicks, other orders are tried and the best kept.
   */
  private layOut(
    open: LabelItem[],
    firstUp: (a: LabelItem, b: LabelItem) => number,
    by: {
      taken: Map<string, Rect>;
      best: (i: LabelItem) => Candidate | null;
      costOf: (q: Rect, dir: number, ring: number, i: LabelItem) => number;
      settle: (list: LabelItem[]) => void;
    }
  ) {
    if (open.length === 0) return;
    const { taken, best, costOf, settle } = by;
    const orders = [
      open,
      ...[(i: LabelItem) => -i.w, (i: LabelItem) => i.x, (i: LabelItem) => -i.x].map((key) =>
        [...open].sort((a, b) => firstUp(a, b) || key(a) - key(b) || (a.id < b.id ? -1 : 1))
      ),
    ];
    let least = Infinity;
    let kept: { slots: Map<string, Slot>; taken: Map<string, Rect> } | null = null;
    for (let n = 0; n < orders.length && n < LAYOUT_TRIES; n++) {
      const order = orders[n];
      this.slots.clear();
      taken.clear();
      settle(order);
      // Everybody looks once more, now that all the others are known.
      for (const i of order) {
        const slot = this.slots.get(i.id);
        const now = taken.get(i.id);
        const q = slot && now && best(i);
        if (!slot || !now || !q || q.cost + 1 >= costOf(now, slot.dir, slot.ring, i)) continue;
        taken.set(i.id, q);
        this.slots.set(i.id, { ...slot, dir: q.dir, ring: q.ring });
      }
      let total = 0;
      let worst = { cost: 0, i: order[0] };
      for (const i of order) {
        const slot = this.slots.get(i.id);
        const now = taken.get(i.id);
        const cost = slot && now ? costOf(now, slot.dir, slot.ring, i) : i.optional ? FAR_COST : 1000;
        // One label far away looks worse than two a little off.
        total += cost + Math.max(0, cost - FAR_COST);
        if (cost > worst.cost) worst = { cost, i };
      }
      if (total < least) {
        least = total;
        kept = { slots: new Map(this.slots), taken: new Map(taken) };
        // Next, the same order with the worst placed label picking first.
        orders.splice(n + 1, 0, [worst.i, ...order.filter((i) => i !== worst.i)].sort(firstUp));
      }
      if (total < open.length * GOOD_ENOUGH) break;
    }
    if (!kept) return;
    this.slots = kept.slots;
    taken.clear();
    kept.taken.forEach((r, id) => taken.set(id, r));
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
          if (r) this.springs.to(j.id, r.x + r.w / 2 - j.x, r.y + r.h / 2 - j.y, 0);
        }
        return targets;
      }
      // From rest: with the speed it had, a label that hopped ahead would shoot past its spot and swing back.
      if (at.x !== from.x || at.y !== from.y) this.springs.to(i.id, at.x + at.w / 2 - i.x, at.y + at.h / 2 - i.y, 0);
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
