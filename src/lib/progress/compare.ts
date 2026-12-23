/**
 * "Is it working?": the last GOAL_WINDOW matches against the GOAL_WINDOW
 * before them, for the Progress tab. Each side is judged on summed raw counts
 * (aggregateWindow), so one short match can't swing it. A side with too few
 * matches or tries gives no verdict; a change too small to matter is "flat",
 * a bigger one inside the player's own match-to-match noise is "swing". A goal
 * of the week is compared with the plan's own start instead (`compareWeek`).
 * Pure, covered by `npm run test:progress`.
 */
import { enoughTries } from "@/lib/friends/ranking";
import { GOAL_WINDOW, MIN_COMPARE_MATCHES, heldTarget, type OnTarget } from "./goals";
import { SPREAD, noise, variance, verdictOf, type FormVerdict } from "./noise";
import {
  PROGRESS_METRICS,
  aggregateWindow,
  meets,
  type Direction,
  type MatchInput,
  type MatchPoint,
  type ProgressMetricDef,
} from "./metrics";

export { MIN_COMPARE_MATCHES, heldTarget } from "./goals";
export type { FormVerdict } from "./noise";

/** Analysed matches from which both sides can have enough. */
export const COMPARE_FROM_MATCHES = GOAL_WINDOW + MIN_COMPARE_MATCHES;

export interface FormSide {
  value: number | null;
  /** Enough matches and tries to judge it. */
  enough: boolean;
}

export interface FormChange {
  before: FormSide;
  now: FormSide;
  /** null = too little data on either side. */
  change: FormVerdict | null;
}

const present = (xs: Array<number | null>) => xs.filter((v): v is number => v != null);

type Judged = Pick<ProgressMetricDef, "direction" | "decimals">;

/** null with too little on either side. */
const change = (def: Judged, before: FormSide, now: FormSide, error: number, spread: number): FormVerdict | null =>
  before.enough && now.enough ? verdictOf(def, before.value!, now.value!, error, spread) : null;

const windows = <T>(list: T[]) => [list.slice(-2 * GOAL_WINDOW, -GOAL_WINDOW), list.slice(-GOAL_WINDOW)] as const;

/** Mistakes per match (goals without a metric), oldest → newest; null = a match not analysed. */
export function compareCounts(perMatch: Array<number | null>): FormChange {
  const [a, b] = windows(perMatch).map(present);
  const side = (xs: number[]): FormSide => ({
    value: xs.length > 0 ? Math.round((xs.reduce((s, v) => s + v, 0) / xs.length) * 10) / 10 : null,
    enough: xs.length >= MIN_COMPARE_MATCHES,
  });
  const [before, now] = [side(a), side(b)];
  return { before, now, change: change({ direction: "lower", decimals: 1 }, before, now, noise(a, b), SPREAD.week) };
}

/**
 * The same value in every match comes from few tries or luck, not from a player
 * without ups and downs, so one or two new matches prove nothing.
 */
export const sameEveryMatch = (before: number[], week: number[]): boolean => week.length < MIN_COMPARE_MATCHES && (variance(before, week) ?? 0) < 1e-9;

/**
 * A goal of the week: from the plan's starting value (the matches before
 * Monday) to the last GOAL_WINDOW matches. Early in the week the two share
 * matches, and only those that differ can move the average, so the noise is
 * counted from each match's weight in the difference.
 *
 * `values` = one per match, oldest → newest; `played` = how many of them are
 * from this week. Without any there is nothing to compare yet. `unclear` =
 * the plan already says this week can't show a change (too few tries).
 */
export function compareWeek(def: Judged, start: number | null, now: FormSide, values: Array<number | null>, played: number, unclear = false): FormChange {
  const before: FormSide = { value: start, enough: start != null };
  if (played <= 0) return { before: { value: null, enough: false }, now, change: null };
  const first = Math.max(0, values.length - played);
  const has = (from: number, to: number) => values.flatMap((v, i) => (v != null && i >= from && i < to ? [i] : []));
  const a = has(first - GOAL_WINDOW, first);
  const b = has(values.length - GOAL_WINDOW, values.length);
  const old = present(values.slice(Math.max(0, first - GOAL_WINDOW), first));
  const week = present(values.slice(first));
  const usual = variance(old, week);
  if (usual == null || b.length === 0 || unclear || sameEveryMatch(old, week)) return { before, now, change: null };
  // Late in a busy week the oldest matches behind the start are no longer in the list.
  const inA = Math.max(a.length, MIN_COMPARE_MATCHES);
  const weights = values.reduce<number>((sum, _, i) => sum + ((b.includes(i) ? 1 / b.length : 0) - (a.includes(i) ? 1 / inA : 0)) ** 2, (inA - a.length) / inA ** 2);
  return { before, now, change: change(def, before, now, Math.sqrt(usual * weights), SPREAD.week) };
}

/** Every metric, recent matches against earlier ones. Both lists oldest → newest, of the same matches. */
export function compareForm(matches: MatchInput[], points: MatchPoint[]): Map<string, FormChange> {
  const [oldPoints, newPoints] = windows(points);
  const [before, now] = windows(matches).map((m, i) => ({ matches: m, points: i === 0 ? oldPoints : newPoints, total: aggregateWindow(m) }));

  return new Map(
    PROGRESS_METRICS.map((def) => {
      const [b, n] = [before, now].map((s) => {
        const values = present(s.points.map((p) => p.values[def.key].value));
        const total = s.total[def.key];
        return { values, side: { value: total.value, enough: values.length >= MIN_COMPARE_MATCHES && enoughTries(def, total, s.matches) } };
      });
      return [def.key, { before: b.side, now: n.side, change: change(def, b.side, n.side, noise(b.values, n.values), SPREAD.list) }];
    })
  );
}

/** Which matches the two averages cover, as [from, to) indexes, and where the dashed line stands. */
export interface ChartSpan {
  before: [number, number] | null;
  now: [number, number];
  split: number | null;
}

/** The last five against the five before them. */
export function lastFiveSpan(n: number): ChartSpan {
  const split = Math.max(0, n - GOAL_WINDOW);
  return { before: split > 0 ? [Math.max(0, split - GOAL_WINDOW), split] : null, now: [split, n], split: split > 0 ? split : null };
}

/** A goal of the week: the five matches before Monday, the last five, the line on Monday. */
export function weekSpan(n: number, played: number): ChartSpan {
  const split = Math.max(0, n - played);
  const known = played > 0 && split > 0;
  return { ...lastFiveSpan(n), before: known ? [Math.max(0, split - GOAL_WINDOW), split] : null, split: known ? split : null };
}

/** What the arrow of one metric says; "worseMet" = down, but still on goal, so nothing to worry about. */
export type ChangeKey = FormVerdict | "worseMet" | "alone" | "few";
export const CHANGE_KEYS: ChangeKey[] = ["better", "worse", "worseMet", "swing", "flat", "alone", "few"];

export function changeKey(direction: Direction, goal: number | null, form: FormChange): ChangeKey {
  if (form.change == null) return form.now.enough ? "alone" : "few";
  return form.change === "worse" && goal != null && meets(direction, form.now.value, goal) ? "worseMet" : form.change;
}

/** "onAverage" = the average is on target, but thanks to a few matches only. */
export type GoalVerdict = "met" | "onAverage" | "closer" | "worse" | "swing" | "flat" | "alone" | "few";
export const GOAL_VERDICTS: GoalVerdict[] = ["met", "onAverage", "closer", "worse", "swing", "flat", "alone", "few"];

/**
 * Where the player stands with one target. Reached = the average is on target
 * and so are more than half of the matches behind it (`heldTarget`). "alone" =
 * known now, but nothing earlier to compare with; "few" = too little now, or
 * too little since the start to tell.
 */
export function goalVerdict(direction: Direction, target: number, form: FormChange, { hits, counted }: OnTarget): GoalVerdict {
  if (!form.now.enough) return "few";
  if (meets(direction, form.now.value, target)) return counted < MIN_COMPARE_MATCHES ? "few" : heldTarget(hits, counted) ? "met" : "onAverage";
  if (form.change == null) return form.before.enough ? "few" : "alone";
  return form.change === "better" ? "closer" : form.change;
}

/** Position of the target on every track, in % of its width; right of it = met. */
export const TRACK_TARGET = 82;
/** Closer than this (in % of the track) the two dots would cover each other. */
export const TRACK_NEAR = 4;
const TRACK_START = 12;
const TRACK_END = 97;

/**
 * Where a value sits on a track whose right side is always better. The worse
 * of the two values starts the track, unless both are close to the target:
 * then the scale is a quarter of the target, so "almost there" looks like it.
 */
export function trackScale(direction: Direction, target: number, values: Array<number | null>): (v: number) => number {
  const ahead = (v: number) => (direction === "higher" ? v - target : target - v);
  const gaps = present(values).map(ahead);
  const missing = Math.max(0, ...gaps.map((g) => -g), Math.abs(target) * 0.25) || 1;
  const over = Math.max(0, ...gaps);
  const step = (TRACK_TARGET - TRACK_START) / missing;
  const past = Math.min(step, over > 0 ? (TRACK_END - TRACK_TARGET) / over : step);
  return (v) => {
    const g = ahead(v);
    return Math.min(TRACK_END, Math.max(TRACK_START, TRACK_TARGET + g * (g > 0 ? past : step)));
  };
}
