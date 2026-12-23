/**
 * Weekly training plan (S15). Built from the player's last matches: the
 * issues the report would rank first over the whole window (re-ranked by the
 * player's ratings of earlier advice), a numeric target for each, drills from
 * the drill library and a 7-day schedule. Deterministic and pure, so the plan
 * exists without the Claude API; the AI only writes the prose around it and
 * can't change a target, a drill or a day. Covered by `npm run test:coach`.
 *
 * The week is frozen: once a plan exists (FREEZE_MIN_MATCHES), its focuses,
 * starting values and targets stay until Sunday and only "now" moves, so a
 * target never runs away from a player who improves. A focus is replaced only
 * when its type is gone or the player rejected the advice; the rejected one
 * waits aside until Sunday and takes its place back when the player undoes it.
 * A value from too few tries (status "none") sets nothing: until the first one
 * that can be judged, the target is the long-term goal and may still move.
 *
 * Moments of a hidden type are never read: a review confirmed none of them.
 * Its metric may still be a focus, one without examples.
 */
import type { MetricStatus } from "@/lib/analysis/aim";
import { findingDef, isFindingType, type FindingCategory } from "@/lib/findings/catalog";
import { isHiddenMetric, isHiddenType } from "@/lib/findings/hidden";
import { buildReport, isActionable, playerMetrics, SEVERITY_RANK, type ReportIssue } from "@/lib/findings/report";
import {
  aggregateAim,
  aggregateMechanics,
  aggregateTactics,
  aggregateUtility,
  aggregateWindow,
  buildHistory,
  meets,
  progressMetric,
  type Direction,
  type MatchInput,
  type ProgressMetricDef,
  type ProgressMetricKey,
} from "@/lib/progress/metrics";
import { enoughTries, needsTries } from "@/lib/friends/ranking";
import { sameEveryMatch } from "@/lib/progress/compare";
import { GOAL_WINDOW, judgedPerMatch, onTarget } from "@/lib/progress/goals";
import { longTermGoal, type ProMedians } from "@/lib/progress/targets";
import { DRILLS, drillsFor, type DrillId } from "./drills";
import { rerank, type FeedbackWeights } from "./ranking";

/** Bump when the plan's shape or rules change; stored plans are rebuilt. */
export const PLAN_VERSION = 6;
export const PLAN_WINDOW = 10;
export const FOCUS_COUNT = 3;
/** At most this many focuses from one category, so the week isn't one-note. */
const MAX_PER_CATEGORY = 2;
/** Fewer matches than this say little: the plan may still change during the week. */
export const FREEZE_MIN_MATCHES = 3;
const DRILLS_PER_FOCUS = 2;
const EXAMPLES_PER_FOCUS = 2;
const MATCH_MINUTES = 40;
const REVIEW_MINUTES = 20;
/** Weekly target for moments: this share of the current rate per match. */
const MOMENT_CUT = 0.6;

export interface PlanFinding {
  id: string;
  matchId: string;
  steamId: string;
  type: string;
  severity: string;
  costly: boolean;
  roundNumber: number;
  tick: number;
}

export interface PlanInput {
  /** Monday of the plan's week, YYYY-MM-DD. */
  weekStart: string;
  /** The player's latest matches, oldest → newest. */
  matches: MatchInput[];
  /** The player's findings in those matches. */
  findings: PlanFinding[];
  weights?: FeedbackWeights | null;
  /** Advice the player turned down in this week's plan: it doesn't come back this week. */
  rejected?: readonly string[];
  /** The plan already stored for this week and player. */
  stored?: TrainingPlanContent | null;
  /** The player's own goals, metric → target. */
  goals?: Record<string, number>;
  /** Pro median per metric, the same numbers the screens show; no goal is stricter. */
  pros?: ProMedians;
}

export interface PlanTarget {
  metric: ProgressMetricKey;
  unit: string;
  direction: Direction;
  decimals: number;
  /** Average when the week started, fixed for the week; null with too few matches or tries before it. */
  start: number | null;
  /** Average of the last GOAL_WINDOW matches; null with too few tries. */
  current: number | null;
  /** This week's target: the goal, or a step towards it when it's far. */
  target: number;
  /** Fixed for the week: set from a value that could be judged. Until then the target is the long-term goal. */
  settled: boolean;
  /** The long-term goal (the player's own or the default), when the metric has one. */
  goal: number | null;
  status: MetricStatus;
  samples: number;
  /** This week can't show a change yet: too few tries, or one or two matches after ones that were all the same. */
  unclear: boolean;
  /** Of the last GOAL_WINDOW matches with a value, how many are on target on their own; counted like the player's own goals. */
  onTarget: number;
  matches: number;
}

export interface PlanFocus {
  type: string;
  category: FindingCategory;
  score: number;
  severity: "high" | "medium" | "low";
  metric: PlanTarget | null;
  /** Mistakes of this type in the last GOAL_WINDOW matches, `onTarget` of them within the target; `start` = per match before the week. */
  moments: { total: number; high: number; matches: number; onTarget: number; start: number | null; perMatch: number; target: number; unclear: boolean };
  drills: DrillId[];
  examples: Array<{ id: string; matchId: string; map: string; /** Of the match, ISO. */ date: string; steamId: string; roundNumber: number; tick: number }>;
}

export type PlanItem =
  | { kind: "drill"; drill: DrillId; focus: string | null; minutes: number }
  | { kind: "match"; focus: string | null; minutes: number }
  | { kind: "review"; focus: null; minutes: number };

export interface PlanDay {
  /** 0 = Monday. */
  day: number;
  items: PlanItem[];
  minutes: number;
}

export interface TrainingPlanContent {
  version: number;
  weekStart: string;
  /** The player's name in their latest match. */
  player: string | null;
  matches: number;
  /** Matches played since Monday: until the first one, "now" is still the start. */
  played: number;
  firstDate: string | null;
  lastDate: string | null;
  /** The player's most played map in the window (for map drills). */
  map: string | null;
  focuses: PlanFocus[];
  /** Every type picked this week, in the order it was picked; the first FOCUS_COUNT not turned down are the focuses. */
  picked: string[];
  /** The picked ones that aren't focuses now: turned down, or a stand-in no longer needed. */
  aside: PlanFocus[];
  days: PlanDay[];
}

/** A value worth setting a target from; too few tries say nothing. */
const judged = (v: { value: number | null; status: MetricStatus } | undefined): number | null => (v && v.status !== "none" ? v.value : null);

const roundTo = (v: number, decimals: number) => {
  const k = 10 ** decimals;
  return Math.round(v * k) / k;
};

/**
 * This week's target for a metric: the goal when it's close, else halfway
 * there. Metrics without a default goal, or with the goal already met while
 * the report still flags them, aim a step better than now (15% / 10%, at
 * least one shown unit).
 */
export function weeklyTarget(
  def: Pick<ProgressMetricDef, "direction" | "decimals" | "goal" | "unit"> & { key?: string },
  current: number | null,
  own?: number | null,
  pros?: ProMedians
): number | null {
  const goal = longTermGoal(def, own, pros);
  if (current == null) return goal;
  if (goal != null && !meets(def.direction, current, goal)) {
    const gap = Math.abs(goal - current);
    if (gap <= Math.abs(goal) * 0.25) return goal;
    return roundTo(current + (goal - current) / 2, def.decimals);
  }
  return stepBetter(def, current, goal != null ? 0.1 : 0.15);
}

function stepBetter(def: Pick<ProgressMetricDef, "direction" | "decimals" | "unit">, current: number, share: number): number {
  const step = 10 ** -def.decimals;
  const better = (v: number) => (def.direction === "higher" ? v : -v);
  let target = roundTo(def.direction === "higher" ? current * (1 + share) : current * (1 - share), def.decimals);
  if (better(target) <= better(current)) target = roundTo(current + (def.direction === "higher" ? step : -step), def.decimals);
  if (target < 0) target = 0;
  if (def.unit === "%" && target > 100) target = 100;
  return target;
}

/** Most frequent map; ties go to the latest. */
export function mainMap(matches: Pick<MatchInput, "map">[]): string | null {
  const count = new Map<string, number>();
  for (const m of matches) count.set(m.map, (count.get(m.map) ?? 0) + 1);
  let best: string | null = null;
  let bestN = 0;
  for (const m of matches) {
    const n = count.get(m.map) ?? 0;
    if (n >= bestN) {
      best = m.map;
      bestN = n;
    }
  }
  return best;
}

/** The window's report: summed counts judged once (like /progress), findings of every match. */
export function windowIssues(matches: MatchInput[], findings: PlanFinding[]): ReportIssue<PlanFinding>[] {
  const metrics = playerMetrics(
    aggregateMechanics(matches.flatMap((m) => (m.mech ? [m.mech] : []))),
    aggregateAim(matches.flatMap((m) => (m.aim ? [m.aim] : []))),
    aggregateTactics(matches.flatMap((m) => (m.tactics ? [m.tactics] : []))),
    aggregateUtility(matches.flatMap((m) => (m.utility ? [m.utility] : [])))
  );
  return buildReport(findings, metrics).issues;
}

/** Up to `count` issues to work on, re-ranked by ratings, at most MAX_PER_CATEGORY per category. */
export function pickFocuses<I extends { type: string; score: number; def: { category: string } }>(
  issues: I[],
  weights: FeedbackWeights | null | undefined,
  count = FOCUS_COUNT,
  /** Categories already taken by the week's kept focuses. */
  taken: string[] = []
): I[] {
  const out: I[] = [];
  const perCategory = new Map<string, number>();
  for (const c of taken) perCategory.set(c, (perCategory.get(c) ?? 0) + 1);
  for (const issue of rerank(issues, weights)) {
    if (out.length >= count) break;
    const n = perCategory.get(issue.def.category) ?? 0;
    if (n >= MAX_PER_CATEGORY) continue;
    out.push(issue);
    perCategory.set(issue.def.category, n + 1);
  }
  return out;
}

/** Where ratings of a plan's advice are stored: per week and player, so a teammate's plan doesn't change yours. */
export function planContext(weekStart: string, steamId: string): string {
  return `plan:${weekStart}:${steamId}`;
}

export function buildTrainingPlan(input: PlanInput): TrainingPlanContent {
  const matches = [...input.matches].sort((a, b) => a.date.localeCompare(b.date) || a.matchId.localeCompare(b.matchId));
  const ids = new Set(matches.map((m) => m.matchId));
  const findings = input.findings.filter((f) => ids.has(f.matchId) && !isHiddenType(f.type));
  const order = new Map(matches.map((m, i) => [m.matchId, i]));
  const matchOf = new Map(matches.map((m) => [m.matchId, m]));
  // "Now" is judged like every goal (last GOAL_WINDOW matches); the start is the same window
  // right before Monday, so without a match this week both are equal.
  const recent = matches.slice(-GOAL_WINDOW);
  const recentPoints = buildHistory(recent);
  const now = aggregateWindow(recent);
  const before = matches.filter((m) => weekStartOf(new Date(m.date)) < input.weekStart);
  const thisWeek = matches.slice(before.length);
  const thisWeekTotal = aggregateWindow(thisWeek);
  const perMatchOf = (key: ProgressMetricKey, window: MatchInput[]) => buildHistory(window).flatMap((p) => p.values[key].value ?? []);
  const base = before.length >= FREEZE_MIN_MATCHES ? before.slice(-GOAL_WINDOW) : null;
  const start = base ? aggregateWindow(base) : null;
  /** Mistakes of a type per analysed match, every severity; null with no analysed match. */
  const count = (type: string, window: MatchInput[]) => {
    const each = new Map(window.filter((m) => m.findings).map((m) => [m.matchId, 0]));
    const found = findings.filter((f) => f.type === type && each.has(f.matchId));
    for (const f of found) each.set(f.matchId, each.get(f.matchId)! + 1);
    return { found, each: [...each.values()], perMatch: each.size > 0 ? roundTo(found.length / each.size, 1) : null };
  };
  const map = mainMap(matches);

  const rejected = new Set(input.rejected ?? []);
  // A type that isn't shown stays out of the plan, unless its metric still says something on its own.
  const shown = (type: string, metric: string | undefined) => isFindingType(type) && (!isHiddenType(type) || (metric != null && !isHiddenMetric(metric)));
  const issues = windowIssues(matches, findings).filter((i) => isActionable(i) && shown(i.type, i.metric?.key) && !rejected.has(i.type));

  // This week's focuses stay; free places are filled with the worst remaining issues.
  const stored = input.stored?.version === PLAN_VERSION && input.stored.weekStart === input.weekStart ? input.stored : null;
  const settled = stored != null && stored.matches >= FREEZE_MIN_MATCHES;
  const known = new Map([...(stored?.focuses ?? []), ...(stored?.aside ?? [])].map((f) => [f.type, f]));
  // A plan that may still change keeps only what the player turned down, so it can be taken back.
  const week = (stored?.picked ?? []).flatMap((type) => known.get(type) ?? []).filter((f) => shown(f.type, f.metric?.metric) && (settled || rejected.has(f.type)));
  const kept = week.filter((f) => !rejected.has(f.type)).slice(0, FOCUS_COUNT);
  const fresh = pickFocuses(
    issues.filter((i) => !week.some((f) => f.type === i.type)),
    input.weights,
    FOCUS_COUNT - kept.length,
    kept.map((f) => f.category)
  );
  const plan = [
    ...kept.map((f) => ({ type: f.type, frozen: f as PlanFocus | null, issue: issues.find((i) => i.type === f.type) ?? null })),
    ...fresh.map((i) => ({ type: i.type, frozen: null as PlanFocus | null, issue: i as ReportIssue<PlanFinding> | null })),
  ];

  const usedDrills = new Set<DrillId>(kept.flatMap((f) => f.drills));
  // One target per metric, however many focuses it judges.
  const targets = new Map<ProgressMetricKey, PlanTarget>();
  const focuses: PlanFocus[] = plan.map(({ type, frozen, issue }) => {
    const metricKey = frozen ? frozen.metric?.metric : (issue?.metric?.key as ProgressMetricKey | undefined);
    const def = metricKey ? progressMetric(metricKey) : undefined;
    let metric: PlanTarget | null = def ? targets.get(def.key) ?? null : null;
    if (def && !metric) {
      const v = now[def.key];
      const current = judged(v);
      const from = frozen?.metric ? frozen.metric.start : judged(start?.[def.key]);
      const own = input.goals?.[def.key];
      const target = frozen?.metric?.settled ? frozen.metric.target : weeklyTarget(def, from ?? current, own, input.pros);
      if (target != null) {
        const { hits, counted } = onTarget(def.direction, target, judgedPerMatch(def, recent, recentPoints));
        metric = {
          metric: def.key,
          unit: def.unit,
          direction: def.direction,
          decimals: def.decimals,
          start: from,
          current,
          target,
          settled: frozen?.metric?.settled === true || (from ?? current) != null,
          goal: longTermGoal(def, own, input.pros),
          status: v.status,
          samples: v.samples,
          unclear:
            thisWeek.length > 0 &&
            ((needsTries(def) && !enoughTries(def, thisWeekTotal[def.key], thisWeek)) || sameEveryMatch(perMatchOf(def.key, before.slice(-GOAL_WINDOW)), perMatchOf(def.key, thisWeek))),
          onTarget: hits,
          matches: counted,
        };
        targets.set(def.key, metric);
      }
    }
    const found = issue?.findings ?? [];
    const recently = count(type, recent);
    const perMatch = recently.perMatch ?? 0;
    const momentTarget = frozen ? frozen.moments.target : roundTo(Math.floor(perMatch * MOMENT_CUT * 10) / 10, 1);

    // Prefer drills no other focus took yet, then the best match; with no moment to show, none that needs one.
    const candidates = drillsFor(type, found.length > 0).map((d) => d.id);
    const kept = frozen?.drills.filter((d) => candidates.includes(d)) ?? [];
    const drills =
      kept.length > 0
        ? kept
        : [...candidates.filter((d) => !usedDrills.has(d)), ...candidates.filter((d) => usedDrills.has(d))].slice(0, DRILLS_PER_FOCUS);
    for (const d of drills) usedDrills.add(d);

    const examples = [...found]
      .sort(
        (a, b) =>
          (SEVERITY_RANK[a.severity] ?? 3) - (SEVERITY_RANK[b.severity] ?? 3) ||
          Number(b.costly) - Number(a.costly) ||
          (order.get(b.matchId) ?? 0) - (order.get(a.matchId) ?? 0) ||
          a.roundNumber - b.roundNumber
      )
      .slice(0, EXAMPLES_PER_FOCUS)
      .map((f) => ({ id: f.id, matchId: f.matchId, map: matchOf.get(f.matchId)!.map, date: matchOf.get(f.matchId)!.date, steamId: f.steamId, roundNumber: f.roundNumber, tick: f.tick }));

    return {
      type,
      category: findingDef(type).category,
      score: issue?.score ?? 0,
      severity: issue?.severity ?? frozen?.severity ?? "low",
      metric,
      moments: {
        total: recently.found.length,
        high: recently.found.filter((f) => f.severity === "high").length,
        matches: recently.each.length,
        onTarget: onTarget("lower", momentTarget, recently.each).hits,
        start: frozen ? frozen.moments.start : base ? count(type, base).perMatch : null,
        perMatch,
        target: momentTarget,
        unclear: thisWeek.length > 0 && sameEveryMatch(count(type, before.slice(-GOAL_WINDOW)).each, count(type, thisWeek).each),
      },
      drills,
      examples,
    };
  });

  return {
    version: PLAN_VERSION,
    weekStart: input.weekStart,
    player: matches[matches.length - 1]?.player.name ?? null,
    matches: matches.length,
    played: matches.length - before.length,
    firstDate: matches[0]?.date ?? null,
    lastDate: matches[matches.length - 1]?.date ?? null,
    map,
    focuses,
    picked: [...week.map((f) => f.type), ...fresh.map((i) => i.type)],
    aside: week.filter((f) => !kept.includes(f)),
    days: buildSchedule(focuses),
  };
}

/** Which focus each day trains: the first focus most, then the second, then the third. */
const DAY_FOCUS = [0, 1, 0, 2, 1, 0];
const MATCH_DAYS = new Set([1, 3, 5]);

export function buildSchedule(focuses: Pick<PlanFocus, "type" | "category" | "drills">[]): PlanDay[] {
  const shooting = focuses.some((f) => f.category === "shooting");
  const warmup: DrillId = shooting ? "aim_botz_strafe" : "aim_botz_tap";
  const seen = new Map<string, number>();
  const days: PlanDay[] = [];
  for (let day = 0; day < 7; day++) {
    const items: PlanItem[] = [];
    if (day === 6) {
      items.push({ kind: "drill", drill: warmup, focus: null, minutes: DRILLS[warmup].minutes });
      items.push({ kind: "review", focus: null, minutes: REVIEW_MINUTES });
    } else {
      const focus = focuses.length > 0 ? focuses[DAY_FOCUS[day] % focuses.length] : null;
      let drill: DrillId | null = null;
      if (focus && focus.drills.length > 0) {
        // The warm-up already trains it; rotate through the focus's other drills.
        const rotation: DrillId[] = focus.drills.filter((d) => d !== warmup);
        const list: DrillId[] = rotation.length > 0 ? rotation : focus.drills;
        const n = seen.get(focus.type) ?? 0;
        seen.set(focus.type, n + 1);
        drill = list[n % list.length];
      }
      if (drill !== warmup) items.push({ kind: "drill", drill: warmup, focus: null, minutes: DRILLS[warmup].minutes });
      if (drill) items.push({ kind: "drill", drill, focus: focus!.type, minutes: DRILLS[drill].minutes });
      else if (!focus) items.push({ kind: "drill", drill: "dm_discipline", focus: null, minutes: DRILLS.dm_discipline.minutes });
      if (MATCH_DAYS.has(day)) items.push({ kind: "match", focus: focus?.type ?? null, minutes: MATCH_MINUTES });
    }
    days.push({ day, items, minutes: items.reduce((s, i) => s + i.minutes, 0) });
  }
  return days;
}

/** Monday (YYYY-MM-DD) of the week containing `date`, in Europe/Warsaw. */
export function weekStartOf(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dayIndex = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"));
  const local = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day"))));
  local.setUTCDate(local.getUTCDate() - Math.max(0, dayIndex));
  return local.toISOString().slice(0, 10);
}

