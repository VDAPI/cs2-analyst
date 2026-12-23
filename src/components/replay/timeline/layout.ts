/**
 * Where everything sits on the timeline, in CSS pixels. Pure, covered by
 * scripts/test-round-state.ts.
 */
import { BOMB_S, ROUND_S, fmtClock } from "@/lib/replay/clock";
import type { RoundKill, RoundState } from "@/lib/replay/round-state";
import { TICK_RATE, type Side } from "@/lib/replay/types";

/** Radius of a death marker. */
export const DOT_R = 9;
/** Room for the "!" above the top marker. */
const TOP = DOT_R + 5;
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

/**
 * The death under the pointer. A finger gets 24 px to each side and its
 * bundle's full height; a mouse has to be on the marker.
 */
export function hitDeath(groups: DeathGroup[], x: number, y: number, touch: boolean): DeathMark | null {
  let best: DeathMark | null = null;
  let bestD = touch ? 24 : DOT_R + 2;
  for (const g of groups) {
    const inRow = touch ? y <= LINES_HEIGHT + 4 && (g.side === "CT") === y < MIDDLE : Math.abs(y - g.y) <= DOT_R + 2;
    if (!inRow) continue;
    for (const m of g.marks) {
      const d = Math.abs(m.x - x);
      if (d <= bestD) [best, bestD] = [m, d];
    }
  }
  return best;
}

export interface RulerMark {
  x: number;
  label: string;
  kind: "start" | "time" | "plant";
}

/** Game clock under the lines: 1:55 counting down, 0:40 from the plant. */
export function rulerMarks(state: RoundState, scale: TimeScale, minGap: number): RulerMark[] {
  const { start, end, plant } = state;
  const pxPerS = (scale.width / Math.max(1, end - start)) * TICK_RATE;
  const step = [5, 10, 15, 30].find((s) => s * pxPerS >= minGap) ?? 60;
  const out: RulerMark[] = [{ x: 0, label: fmtClock(ROUND_S), kind: "start" }];
  const room = 42;
  // The plant's label stays clear of the result icon at the end.
  const plantX = plant ? Math.max(20, Math.min(scale.width - 40, scale.tickToX(plant.tick))) : null;

  const add = (from: number, seconds: number, until: number) => {
    for (let s = (Math.ceil(seconds / step) - 1) * step; s > 0; s -= step) {
      const tick = from + (seconds - s) * TICK_RATE;
      if (tick >= until) break;
      const x = scale.tickToX(tick);
      if (x < room + 8 || x > scale.width - 34 || (plantX != null && Math.abs(x - plantX) < room)) continue;
      out.push({ x, label: fmtClock(s), kind: "time" });
    }
  };
  add(start, ROUND_S, plant?.tick ?? end);
  if (plant && plantX != null) {
    if (plantX < room + 10) out.shift();
    out.push({ x: plantX, label: `${plant.site ? `${plant.site} ` : ""}${fmtClock(BOMB_S)}`, kind: "plant" });
    add(plant.tick, BOMB_S, end);
  }
  return out;
}
