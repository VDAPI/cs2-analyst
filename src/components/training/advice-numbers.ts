/**
 * What surrounds the numbers of one piece of advice: whether a pro value
 * helps, whether the matches make a chart, how high a match's bar is. The
 * numbers themselves are the goal's, as in "Dziś" (`weekGoals`). Pure, covered
 * by `npm run test:coach`.
 */
import type { Direction } from "@/lib/progress/metrics";

export interface AdviceBar {
  value: number | null;
  /** Null when the match has too few samples to judge. */
  met: boolean | null;
}

export interface AdviceMetric {
  /** Progress metric; null = counted mistakes per match. */
  key: string | null;
  unit: string;
  decimals: number;
  direction: Direction;
  target: number;
  /** The long-term goal, only when it asks for more than this week's target. */
  goal: number | null;
  /** `n` = pro player-matches behind the median; 0 = an estimate. */
  pro: { value: number; n: number } | null;
  /** One per match, oldest first; empty when they'd say nothing (`worthBars`). */
  bars: AdviceBar[];
}

type Scale = { direction: Direction; unit: string; decimals: number };

const asGood = (direction: Direction, value: number, than: number) => (direction === "higher" ? value >= than : value <= than);

/** Remembered as shut, so the cookie lists the opened drills. */
export const drillPanel = (slot: number) => `porady.cwiczenie-${slot}-opened`;

/** No chart when neither the average nor a single match can be judged. */
export function worthBars(bars: AdviceBar[], known: boolean): AdviceBar[] {
  return bars.some((b) => b.value != null && (known || b.met != null)) ? bars : [];
}

/** A pro median worse than this week's target, or one counted per 24 rounds, would only confuse. */
export function usefulPro(m: Scale & { target: number }, pro: { p50: number; n: number; source: string } | null): AdviceMetric["pro"] {
  if (!pro || m.unit === "" || !asGood(m.direction, pro.p50, m.target)) return null;
  return { value: pro.p50, n: pro.source === "pro" ? pro.n : 0 };
}

/** The long-term goal when it's further than the week's target. */
export function furtherGoal(direction: Direction, goal: number | null, target: number): number | null {
  return goal != null && goal !== target && asGood(direction, goal, target) ? goal : null;
}

/**
 * Value → bar height in %. Up is always better, as on the Progress charts:
 * "higher" grows from zero, "lower" from just past the worst match.
 */
export function barScale(direction: Direction, values: number[]): (v: number) => number {
  const hi = Math.max(...values);
  const lo = direction === "higher" ? 0 : Math.min(...values);
  const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(hi) * 0.1);
  const [from, to] = direction === "higher" ? [0, hi + pad] : [hi + pad, lo - pad];
  return (v) => Math.min(100, Math.max(0, ((v - from) / (to - from)) * 100));
}
