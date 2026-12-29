/**
 * Where everything sits on the timeline, in CSS pixels. Pure, covered by
 * scripts/test-round-state.ts.
 */
import { BOMB_S, ROUND_S, fmtClock } from "@/lib/replay/clock";
import type { FindingView } from "@/lib/findings/view";
import { deathKey, type Moment, type RoundKill, type RoundState } from "@/lib/replay/round-state";
import { TICK_RATE, type Side } from "@/lib/replay/types";

/** Radius of a death marker. */
export const DOT_R = 9;
/** Middle of the row above the lines: mistakes and notes. */
export const ROW_Y = 6;
const ROW = 13;
/** Below that row, with room for the "!" on the top marker. */
const TOP = ROW + DOT_R + 2;
/** Height of one side's five lines, however many players it has. */
const BUNDLE = 25;
const GAP = 4;
const LANES = 5;

export const LINES_HEIGHT = TOP + BUNDLE + GAP + BUNDLE + DOT_R + 2;
/** The whole timeline with its ruler. */
export const TIMELINE_HEIGHT = LINES_HEIGHT + 15;
/** CT is above this, T below. */
export const MIDDLE = TOP + BUNDLE + GAP / 2;

export interface TimeScale {
  start: number;
  end: number;
  width: number;
  /** Clamped to the timeline. */
  tickToX: (tick: number) => number;
  xToTick: (x: number) => number;
}

export function timeScale(start: number, end: number, width: number): TimeScale {
  const span = Math.max(1, end - start);
  const part = (v: number) => Math.min(1, Math.max(0, v));
  return {
    start,
    end,
    width,
    tickToX: (tick) => part((tick - start) / span) * width,
    xToTick: (x) => start + part(x / Math.max(1, width)) * span,
  };
}

/** Line `index` (0 = first to die, on the outside) of `count` on one side. */
export function lane(side: Side, index: number, count: number): { y: number; height: number } {
  const row = BUNDLE / Math.max(LANES, count);
  const height = Math.max(1.5, row - 2);
  // Survivors are always next to the middle, also with fewer than five players.
  const fromMiddle = count - index;
  return side === "CT"
    ? { y: TOP + BUNDLE - fromMiddle * row, height }
    : { y: TOP + BUNDLE + GAP + fromMiddle * row - row, height };
}

export interface DeathMark {
  kill: RoundKill;
  /** Index in `RoundState.kills`. */
  index: number;
  slot: number;
  /** Centre of its number. */
  x: number;
}

/** One marker; deaths of one side closer than a marker's width share it. */
export interface DeathGroup {
  side: Side;
  x: number;
  y: number;
  width: number;
  marks: DeathMark[];
}

const PILL_STEP = DOT_R + 3;
const PILL_PAD = 3;

export function deathGroups(state: RoundState, scale: TimeScale): DeathGroup[] {
  const out: DeathGroup[] = [];
  for (const side of ["CT", "T"] as const) {
    const lines = state.lines[side];
    const groups: { x: number; y: number; mark: DeathMark }[][] = [];
    lines.forEach((l, i) => {
      if (!l.kill) return;
      const { y, height } = lane(side, i, lines.length);
      const x = scale.tickToX(l.kill.tick);
      const item = { x, y: y + height / 2, mark: { kill: l.kill, index: state.kills.indexOf(l.kill), slot: l.slot, x } };
      const last = groups.at(-1);
      if (last && x - last[last.length - 1].x < DOT_R * 1.9) last.push(item);
      else groups.push([item]);
    });
    for (const g of groups) {
      const first = g[0];
      const last = g[g.length - 1];
      const width = g.length > 1 ? g.length * PILL_STEP + 2 * PILL_PAD : 2 * DOT_R;
      const x = Math.min(scale.width - width / 2 + DOT_R - 1, Math.max(width / 2 - DOT_R + 1, (first.x + last.x) / 2));
      const marks =
        g.length === 1
          ? [{ ...first.mark, x }]
          : g.map((m, i) => ({ ...m.mark, x: x - width / 2 + PILL_PAD + (i + 0.5) * PILL_STEP }));
      out.push({ side, x, y: (first.y + last.y) / 2, width, marks });
    }
  }
  return out;
}

// ─── The row above the lines ─────────────────────────────

/** Closest two marks of the row may stand. */
export const MARK_GAP = 13;

export interface RowMark<T> {
  x: number;
  /** Everything the mark stands for; the first one gave it its place. */
  items: T[];
}

/** One mark per item, except that items closer than `gap` join the one placed before them. */
export function thin<T>(items: T[], xOf: (item: T) => number, gap: number): RowMark<T>[] {
  const out: RowMark<T>[] = [];
  for (const item of items) {
    const x = xOf(item);
    let near: RowMark<T> | null = null;
    for (const m of out) if (Math.abs(m.x - x) < gap && (!near || Math.abs(m.x - x) < Math.abs(near.x - x))) near = m;
    if (near) near.items.push(item);
    else out.push({ x, items: [item] });
  }
  return out;
}

const SEVERITY = { high: 0, medium: 1, low: 2 } as const;
/** Narrowest timeline room per mark before the row starts leaving things out. */
const ROOM_PER_MARK = 45;
const MAX_MARKS = 14;

/**
 * The mistakes list on the row. A mistake with a "!" at the death isn't
 * repeated. Too many for a calm row: only serious ones, then neighbours merge.
 */
export function mistakeMarks(listed: Moment[], critical: Map<string, FindingView>, scale: TimeScale): RowMark<Moment>[] {
  const marked = new Set([...critical.values()].map((f) => f.id));
  const limit = Math.max(4, Math.min(MAX_MARKS, Math.floor(scale.width / ROOM_PER_MARK)));
  let shown = listed.filter((m) => !m.items.some((f) => marked.has(f.id)));
  if (shown.length > limit) {
    const serious = shown.filter((m) => m.top.severity === "high");
    if (serious.length > 0) shown = serious;
  }
  shown = [...shown].sort((a, b) => SEVERITY[a.top.severity] - SEVERITY[b.top.severity] || a.top.tick - b.top.tick);
  const x = (m: Moment) => rowX(scale.tickToX(m.top.tick), scale.width);
  let marks = thin(shown, x, MARK_GAP);
  for (let gap = MARK_GAP * 1.5; marks.length > limit; gap *= 1.5) marks = thin(shown, x, gap);
  return marks.sort((a, b) => a.x - b.x);
}

/** Whole mark inside the timeline. */
export const rowX = (x: number, width: number): number => Math.max(5, Math.min(width - 5, x));

/** A mistake and a note of one moment stand this close, half of it each way from that moment. */
const PAIR_GAP = 12;
/** So a mark is never further than this from its own time. */
export const MAX_SHIFT = PAIR_GAP / 2;

/** A note on the row; `tail` = what its number takes beside the pencil, px. */
export interface NoteSpot {
  x: number;
  tail: number;
}

export interface RowPlaces {
  mistakes: number[];
  /** `flip`: the number stands on the pencil's left. */
  notes: { x: number; flip: boolean }[];
}

/**
 * Mistakes and notes on one row: marks too close to tell apart part evenly
 * around their moments. In a crowd they rather touch than leave their time.
 */
export function rowPlaces(mistakes: readonly number[], notes: readonly NoteSpot[], width: number): RowPlaces {
  const half = PAIR_GAP / 2;
  const all = [
    ...mistakes.map((x) => ({ at: x, x, left: half, right: half, tail: 0, flip: false })),
    ...notes.map((n) => {
      const x = rowX(n.x, width);
      return { at: x, x, left: half, right: half, tail: n.tail, flip: false };
    }),
  ];
  // On one spot the note goes second, its number on the free side.
  const row = [...all].sort((a, b) => a.at - b.at);
  row.forEach((m, i) => {
    if (!m.tail) return;
    const free = (n: number, edge: number) => (row[n] ? Math.abs(row[n].at - m.at) : Math.abs(edge - m.at) + half);
    m.flip = free(i + 1, width) < PAIR_GAP + m.tail && free(i - 1, 0) > free(i + 1, width);
    m[m.flip ? "left" : "right"] += m.tail;
  });
  for (let n = 0; n < 24; n++) {
    let moved = false;
    for (let i = 1; i < row.length; i++) {
      const [a, b] = [row[i - 1], row[i]];
      const over = a.x + a.right + b.left - b.x;
      if (over < 0.05) continue;
      const [ax, bx] = [a.x, b.x];
      a.x = Math.max(a.x - over / 2, a.at - MAX_SHIFT, 5);
      b.x = Math.min(b.x + over / 2, b.at + MAX_SHIFT, width - 5);
      moved ||= ax !== a.x || bx !== b.x;
    }
    if (!moved) break;
  }
  const x = all.map((m) => m.x);
  return { mistakes: x.slice(0, mistakes.length), notes: all.slice(mistakes.length).map(({ x, flip }) => ({ x, flip })) };
}

// ─── Behind the round's end ──────────────────────────────

/** Room the survivors' numbers take on the right of the timeline, px; whoever shows them keeps it free. */
export const SURVIVORS_WIDTH = 62;
/** Clear of a death in the last second and of the clip's handle. */
export const SURVIVORS_LEFT = 13;

export interface SurvivorGroup {
  side: Side;
  slots: number[];
  /** Numbers in one row. */
  cols: number;
  /** Where the group's rows start: CT ends and T begins at the middle, where their lines run out. */
  top: number;
}

export const SURVIVOR_ROW = 12;

/** Numbers of those alive at the round's end, one group a side. */
export function survivorGroups(state: RoundState): SurvivorGroup[] {
  return (["CT", "T"] as const).flatMap((side) => {
    const slots = state.lines[side].filter((l) => !l.kill && l.until === state.end).map((l) => l.slot).sort((a, b) => a - b);
    if (slots.length === 0) return [];
    const cols = slots.length === 4 ? 4 : 3;
    const height = Math.ceil(slots.length / cols) * SURVIVOR_ROW;
    return [{ side, slots, cols, top: side === "CT" ? TOP + BUNDLE - height : TOP + BUNDLE + GAP }];
  });
}

// ─── Under the pointer ───────────────────────────────────

export interface Target<T> {
  x: number;
  y: number;
  /** What a mouse has to be within, px each way. */
  r: number;
  value: T;
}

/** A finger gets this far around a mark: 48 px when nothing else is near. */
const FINGER = 24;

/** The nearest mark under the pointer. */
export function hitTarget<T>(targets: Target<T>[], x: number, y: number, touch: boolean): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const [dx, dy] = [Math.abs(t.x - x), Math.abs(t.y - y)];
    const d = Math.hypot(dx, dy);
    if ((touch ? d <= FINGER : dx <= t.r && dy <= t.r) && d < bestD) [best, bestD] = [t.value, d];
  }
  return best;
}

/**
 * Numbers on a shared marker are too close for a finger: a tap goes to the
 * first death, the next one to the next, and after the last around again.
 * `aim` = the event jumped to last, `tick` = where the playhead is; once it
 * has left the marker's moment the count starts afresh.
 */
export function tappedDeath(group: DeathGroup, aim: string | null, tick: number, lead: number): DeathMark {
  const { marks } = group;
  const i = marks.findIndex((m) => deathKey(m.kill.victimSteamId) === aim);
  const near = i >= 0 && tick >= marks[i].kill.tick - lead - 1 && tick <= marks[marks.length - 1].kill.tick + lead;
  return marks[near ? (i + 1) % marks.length : 0];
}

export const deathTargets = (groups: DeathGroup[]): Target<DeathMark>[] =>
  groups.flatMap((g) => g.marks.map((m) => ({ x: m.x, y: g.y, r: DOT_R + 2, value: m })));
export const rowTargets = <T extends { x: number }>(marks: readonly T[]): Target<T>[] => marks.map((m) => ({ x: m.x, y: ROW_Y, r: 8, value: m }));

export interface RulerMark {
  x: number;
  label: string;
  /** `bomb` = seconds left after the plant. */
  kind: "start" | "time" | "plant" | "bomb";
}

/** Seconds between the labels. */
const STEPS = [5, 10, 15, 30, 60];
/** The closest two of them may stand, px: "0:15" is 29 wide. */
const DENSE_GAP = 44;

/** Game clock under the lines: 1:55 counting down, 0:40 from the plant. */
export function rulerMarks(state: RoundState, scale: TimeScale, minGap: number): RulerMark[] {
  const { start, end, plant } = state;
  const pxPerS = (scale.width / Math.max(1, end - start)) * TICK_RATE;
  const step = STEPS.find((s) => s * pxPerS >= minGap) ?? 60;
  const out: RulerMark[] = [{ x: 0, label: fmtClock(ROUND_S), kind: "start" }];
  const room = 50;
  /** The first label after 1:55 leaves a gap like the ones that follow. */
  const first = 76;
  // The plant's label stays clear of the result icon at the end.
  const plantX = plant ? Math.max(20, Math.min(scale.width - 40, scale.tickToX(plant.tick))) : null;

  const add = (kind: "time" | "bomb", from: number, seconds: number, until: number, step: number) => {
    const before = out.length;
    for (let s = (Math.ceil(seconds / step) - 1) * step; s > 0; s -= step) {
      const tick = from + (seconds - s) * TICK_RATE;
      if (tick >= until) break;
      const x = scale.tickToX(tick);
      if (x < first || x > scale.width - 34 || (plantX != null && Math.abs(x - plantX) < room) || out.some((m) => Math.abs(m.x - x) < DENSE_GAP)) continue;
      out.push({ x, label: fmtClock(s), kind });
    }
    return out.length > before;
  };
  add("time", start, ROUND_S, plant?.tick ?? end, step);
  if (plant && plantX != null) {
    if (plantX < room + 8) out.shift();
    out.push({ x: plantX, label: `${plant.site ? `${plant.site} ` : ""}${fmtClock(BOMB_S)}`, kind: "plant" });
    // The bomb's time is short: a denser step rather than no label at all.
    for (const s of STEPS.filter((s) => s <= step).reverse()) if (add("bomb", plant.tick, BOMB_S, end, s)) break;
  }
  return out;
}
