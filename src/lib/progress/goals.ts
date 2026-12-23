/**
 * Goals (S16): a target for one progress metric, met when the average of the
 * last GOAL_WINDOW matches reaches it and most of those matches do too. Pure, covered by `npm run test:progress`.
 */
import type { PlanDay, PlanFocus } from "@/lib/coach/plan";
import { enoughTries } from "@/lib/friends/ranking";
import {
  PROGRESS_METRICS,
  aggregateWindow,
  meets,
  progressMetric,
  type Direction,
  type MatchInput,
  type MatchPoint,
  type MetricValue,
  type ProgressMetricDef,
  type ProgressMetricKey,
} from "./metrics";
import { longTermGoal, type ProMedians } from "./targets";

export const GOAL_WINDOW = 5;
export const MAX_GOALS = 6;
export const SUGGESTED_GOALS = 3;

export interface GoalInput {
  id: string;
  metric: string;
  target: number;
  achievedAt: string | null;
  createdAt: string;
}

/** Of the last GOAL_WINDOW matches with a value (`counted`), how many met the target on their own. */
export interface OnTarget {
  hits: number;
  counted: number;
}

/** `values` = one per match, oldest → newest; null = a match without one, or with too few tries (`judgedPerMatch`). */
export function onTarget(direction: Direction, target: number, values: Array<number | null>): OnTarget {
  const last = values.slice(-GOAL_WINDOW).filter((v) => v != null);
  return { hits: last.filter((v) => meets(direction, v, target)).length, counted: last.length };
}

/** One value per match, null where the match alone has too few tries: 1 of 1 is not a match on target. Both lists are of the same matches. */
export const judgedPerMatch = (def: ProgressMetricDef, matches: MatchInput[], points: MatchPoint[]): Array<number | null> =>
  points.map((p, i) => (enoughTries(def, p.values[def.key], [matches[i]]) ? p.values[def.key].value : null));

/** Matches with enough tries needed before anything is compared or a goal can be reached. */
export const MIN_COMPARE_MATCHES = 3;

/** One lucky match must not finish a goal: more than half of the window's matches have to be on target too (3 of 5), of at least 3 that can be judged. */
export function heldTarget(hits: number, matches: number): boolean {
  return matches >= MIN_COMPARE_MATCHES && hits * 2 > matches;
}

export interface GoalStatus extends OnTarget {
  id: string;
  metric: ProgressMetricKey;
  target: number;
  /** Average of the last GOAL_WINDOW matches. */
  current: number | null;
  /** The average is on target and so are most of its matches. */
  met: boolean;
  achievedAt: string | null;
  /** Met now and never recorded before: the caller stores achievedAt. */
  newlyAchieved: boolean;
}

/** Inputs sorted oldest → newest; points built from the same list. */
export function evaluateGoal(goal: GoalInput, matches: MatchInput[], points: MatchPoint[]): GoalStatus | null {
  const def = progressMetric(goal.metric);
  if (!def) return null;
  const lastMatches = matches.slice(-GOAL_WINDOW);
  const current = aggregateWindow(lastMatches)[def.key].value;
  const { hits, counted } = onTarget(def.direction, goal.target, judgedPerMatch(def, matches, points));
  const met = meets(def.direction, current, goal.target) && heldTarget(hits, counted);

  return {
    id: goal.id,
    metric: def.key,
    target: goal.target,
    current,
    met,
    hits,
    counted,
    achievedAt: goal.achievedAt,
    newlyAchieved: met && !goal.achievedAt,
  };
}

/** A valid target for the metric: finite, non-negative, within a sane range. */
export function validTarget(metric: string, target: unknown): target is number {
  const def = progressMetric(metric);
  if (!def || typeof target !== "number" || !Number.isFinite(target) || target < 0) return false;
  if (def.unit === "%") return target <= 100;
  if (def.unit === "°") return target <= 90;
  if (def.unit === "ms") return target <= 5000;
  if (def.unit === "s") return target <= 60;
  if (def.unit === "$") return target <= 20000;
  return target <= 1000;
}

const STATUS_ORDER = { bad: 0, warn: 1, good: 2, none: 3 } as const;

/** Further than this from the value now (as its share), the long-term goal is offered in two steps. */
const NEAR_GOAL = 0.1;

/** A target the player can reach soon: the long-term goal when it is near, else halfway there; null = no goal or already met. */
export function goalStep(def: ProgressMetricDef, now: number | null, pros?: ProMedians): number | null {
  const goal = longTermGoal(def, null, pros);
  if (goal == null || meets(def.direction, now, goal)) return null;
  if (now == null || Math.abs(goal - now) <= Math.abs(now) * NEAR_GOAL + 1e-9) return goal;
  const half = Number(((now + goal) / 2).toFixed(def.decimals));
  return half === now ? goal : half;
}

export interface SuggestedGoal {
  metric: ProgressMetricKey;
  from: number;
  target: number;
}

/**
 * Goals worth setting: metrics whose long-term goal the window doesn't meet
 * yet, worst-judged first, skipping metrics that already have a goal. The
 * target offered is a step from the value now, not the far end.
 */
export function suggestGoals(
  window: Record<ProgressMetricKey, MetricValue>,
  existing: string[],
  pros?: ProMedians
): SuggestedGoal[] {
  return PROGRESS_METRICS.filter((d) => !existing.includes(d.key))
    .flatMap((d) => {
      const v = window[d.key];
      const target = v.value != null && v.status !== "none" ? goalStep(d, v.value, pros) : null;
      return target != null ? [{ def: d, from: v.value!, target, v }] : [];
    })
    .sort((a, b) => STATUS_ORDER[a.v.status] - STATUS_ORDER[b.v.status])
    .slice(0, SUGGESTED_GOALS)
    .map(({ def, from, target }) => ({ metric: def.key, from, target }));
}

/**
 * The nearest day of the weekly plan (today first, then forward, wrapping to
 * Monday) that trains a goal: `key` is its metric, or the finding type when no
 * metric judges it. Days with a drill for it win over days that only play a
 * match with it in mind; null = the plan doesn't train it this week.
 */
export function practiceDay(
  plan: { days: PlanDay[]; focuses: Array<Pick<PlanFocus, "type"> & { metric: { metric: string } | null }> },
  key: string,
  today: number
): number | null {
  const types = new Set(plan.focuses.filter((f) => (f.metric ? f.metric.metric : f.type) === key).map((f) => f.type));
  const ahead = [...plan.days].sort((a, b) => ((a.day - today + 7) % 7) - ((b.day - today + 7) % 7));
  const trains = (d: PlanDay, kind: "drill" | "match") => d.items.some((i) => i.kind === kind && i.focus != null && types.has(i.focus));
  return (ahead.find((d) => trains(d, "drill")) ?? ahead.find((d) => trains(d, "match")))?.day ?? null;
}
