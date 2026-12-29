/**
 * One player's numbers next to the other players of the same match (or, on
 * the profile, of the same matches): where they stand, and which few numbers
 * really stand out from the rest.
 *
 * The match itself is the yardstick because it is the only one that is always
 * true: same map, same rounds, same analysis. A pro median joins the axis only
 * when it was measured on pro demos (`measuredNorm`), never an estimate.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { METRIC_DIRECTION, type MetricDirection, type ProNorm } from "@/lib/norms/norms";
import { isCrowdTie } from "./axis-lanes";
import { causeOf } from "./causes";
import { UNJUDGED_METRICS } from "./hidden";
import type { ReportMetric } from "./report";
import type { Situation } from "./situations";

/** Under this many tries a rate says more about luck than about the player. */
export const MIN_NUMBER_SAMPLES = 8;
/** Fewer other players with enough tries than this are no yardstick. */
export const MIN_PEERS = 5;
export const NUMBERS_SHOWN = 3;
/** 95%, two-sided: a gap smaller than this many standard errors is noise. */
export const Z_STANDS_OUT = 1.96;
/** Bullets of one spray hit or miss together, so they are worth fewer tries than they count. */
export const BULLET_SPREAD = 1.3;
const BULLET_METRICS = new Set(["spray", "hs"]);
/** Standing out also means being one of this many at either end of a match. */
const END_PLACES = 3;
/** Under this share of the players beaten (or over the rest) is an end of a bigger crowd. */
const END_SHARE = 30;
/** An unproven "best" is praise: it takes the top fifth, so third of ten is just a good place. */
const BEST_SHARE = 20;
/** Averages and medians have no tries to compute an error from: they must leave the others' middle half by this much of its width. */
const SPREAD_OUT = 0.75;
/** …and by more than what the demo can measure. */
const PRECISION: Record<string, number> = { "ms": 20, "°": 0.5, "s": 0.2, "HP": 4, "$": 50 };
/** Share of the axis left free at both ends. */
const AXIS_PAD = 4;


/** Pro norm measured on pro demos; estimates from public sources are never shown next to a player. */
export const measuredNorm = (norm: ProNorm | null | undefined): ProNorm | null => (norm?.source === "pro" ? norm : null);

/** Metrics that lead to their mistake's moments, so one mistake isn't linked from three numbers. */
const LEADS_TO_MOMENTS = new Set([
  "moving_first", "spray", "crosshair", "dry_peek", "reload", "noise", "jump", "traded_deaths", "trades", "unused_utility", "team_flash",
]);

export type NumberMetric = Pick<ReportMetric, "key" | "value" | "unit" | "samples">;

/** Another player's value of a metric. */
export interface Peer {
  steamId: string;
  name: string;
  mate: boolean;
  value: number;
  samples: number;
}

export interface PlayerNumbers {
  steamId: string;
  name: string;
  mate: boolean;
  metrics: NumberMetric[];
}

export interface AxisDot extends Omit<Peer, "samples"> {
  /** 0–100, better to the right. */
  pos: number;
}

/** Where the players of the match sit on one number, left to right. */
export interface Axis {
  /** Null when the player has too few tries. */
  me: number | null;
  others: AxisDot[];
  /** The middle player of the others. */
  median: { value: number; pos: number };
  pro: { value: number; pos: number } | null;
}

export interface Standing {
  /** Equal values share their places: 2–4. */
  from: number;
  to: number;
  of: number;
  /** Share of the others the player beats, ties counting half; for crowds bigger than a match. */
  beats: number;
}

/** Among the first or the last of a crowd. */
const isNearEnd = (s: Standing, side: "best" | "worst", share = END_SHARE) => (side === "best" ? s.beats >= 100 - share : s.beats <= share);

export interface NumberRow {
  metric: ReportMetric;
  axis: Axis;
  standing: Standing;
  /** The clearly good or bad side; null = within the noise of the match. */
  out: "best" | "worst" | null;
  /** How far out, for ordering. */
  score: number;
  /** Keys of the player's situations with this mistake: the costly ones, or every one when none cost anything. */
  situations: string[];
  /** Those situations were costly. */
  costly: boolean;
}

export const enough = <M extends NumberMetric>(m: M): m is M & { value: number } =>
  m.value != null && Number.isFinite(m.value) && (m.unit === "" || m.samples >= MIN_NUMBER_SAMPLES);

function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  return sorted[lo] + (sorted[Math.ceil(at)] - sorted[lo]) * (at - lo);
}

/** Better to the right; the ends are the worst and the best value drawn. */
export function buildAxis(me: number | null, peers: Peer[], direction: MetricDirection, pro: number | null = null): Axis {
  const values = peers.map((p) => p.value).sort((a, b) => a - b);
  const median = Math.round(quantile(values, 0.5) * 10) / 10;
  const all = [...values, ...(me == null ? [] : [me]), ...(pro == null ? [] : [pro])];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pos = (v: number) => {
    if (hi === lo) return 50;
    const share = (v - lo) / (hi - lo);
    return Math.round((AXIS_PAD + (direction === "lower" ? 1 - share : share) * (100 - 2 * AXIS_PAD)) * 10) / 10;
  };
  const others: AxisDot[] = peers
    .map((p) => ({ steamId: p.steamId, name: p.name, mate: p.mate, value: p.value, pos: pos(p.value) }))
    .sort((a, b) => a.pos - b.pos);
  return {
    me: me == null ? null : pos(me),
    others,
    median: { value: median, pos: pos(median) },
    pro: pro == null ? null : { value: pro, pos: pos(pro) },
  };
}

export function standingOf(me: number, others: number[], direction: MetricDirection): Standing {
  const better = others.filter((v) => (direction === "lower" ? v < me : v > me)).length;
  const equal = others.filter((v) => v === me).length;
  return {
    from: better + 1,
    to: better + equal + 1,
    of: others.length + 1,
    beats: Math.round(((others.length - better - equal / 2) / Math.max(1, others.length)) * 100),
  };
}

/** Standard errors between a share of `n` tries and a share of `m` others; whole events, so half an event less. */
export function shareGap(mine: number, n: number, rest: number, m: number, spread = 1): number {
  if (n <= 0 || m <= 0) return 0;
  const pooled = (mine * n + rest * m) / (n + m);
  const inverse = 1 / n + 1 / m;
  const error = Math.sqrt(pooled * (1 - pooled) * inverse) * spread;
  return error > 0 ? (Math.sign(mine - rest) * Math.max(0, Math.abs(mine - rest) - inverse / 2)) / error : 0;
}

/**
 * How far the player's number is from the rest beyond noise, better side
 * positive; 0 = could be chance. A rate is tested against everyone else's
 * tries put together; anything else has to leave the others' middle half.
 */
export function standsOut(me: NumberMetric & { value: number }, peers: Peer[], direction: MetricDirection): number {
  if (me.unit === "" || peers.length < MIN_PEERS) return 0;
  const sign = direction === "lower" ? -1 : 1;
  if (me.unit === "%") {
    const tries = peers.reduce((s, p) => s + p.samples, 0);
    const rest = peers.reduce((s, p) => s + (p.value / 100) * p.samples, 0) / tries;
    const z = shareGap(me.value / 100, me.samples, rest, tries, BULLET_METRICS.has(me.key) ? BULLET_SPREAD : 1) * sign;
    return Math.abs(z) >= Z_STANDS_OUT ? z : 0;
  }
  const values = peers.map((p) => p.value).sort((a, b) => a - b);
  const [p25, p75] = [quantile(values, 0.25), quantile(values, 0.75)];
  const gap = me.value > p75 ? me.value - p75 : me.value < p25 ? me.value - p25 : 0;
  const least = Math.max((p75 - p25) * SPREAD_OUT, PRECISION[me.unit] ?? 0);
  // On the same scale as the rates: just enough = Z_STANDS_OUT.
  return gap !== 0 && Math.abs(gap) >= least ? Math.sign(gap) * sign * Math.min(6, (Math.abs(gap) / least) * Z_STANDS_OUT) : 0;
}

/** The situations a number leads to. `always` also for metrics that usually leave the link to a neighbour. */
export function situationsOf(metric: Pick<ReportMetric, "key" | "type">, all: Situation[], always = false): Pick<NumberRow, "situations" | "costly"> {
  // A missed first bullet standing still is not a "shot while moving".
  const cause = metric.key === "first_bullet" || !(always || LEADS_TO_MOMENTS.has(metric.key)) ? null : causeOf(metric.type);
  const mine = cause ? all.filter((s) => s.causes.includes(cause)) : [];
  const costly = mine.filter((s) => s.costly);
  return { situations: (costly.length > 0 ? costly : mine).map((s) => s.key), costly: costly.length > 0 };
}

/**
 * One metric of the player against the others; null when either side has too
 * few tries or the metric has no better side. `crowd` = more than one match
 * behind the others, so an end is a share of them and not a place.
 */
export function numberRow(
  metric: ReportMetric,
  others: PlayerNumbers[],
  { proOf, situations = [], crowd = false }: { proOf?: (metric: string) => ProNorm | null; situations?: Situation[]; crowd?: boolean } = {}
): NumberRow | null {
  const direction = METRIC_DIRECTION[metric.key];
  if (!direction || !enough(metric)) return null;
  const peers = peersOf(metric.key, others);
  if (peers.length < MIN_PEERS) return null;
  const { value } = metric;
  const standing = standingOf(value, peers.map((p) => p.value), direction);
  const score = UNJUDGED_METRICS.has(metric.key) ? 0 : standsOut(metric, peers, direction);
  const top = crowd ? isNearEnd(standing, "best") : standing.to <= END_PLACES;
  const bottom = crowd ? isNearEnd(standing, "worst") : standing.from > standing.of - END_PLACES;
  return {
    metric,
    axis: buildAxis(value, peers, direction, metric.unit === "" ? null : measuredNorm(proOf?.(metric.key))?.p50 ?? null),
    standing,
    out: score > 0 && top ? "best" : score < 0 && bottom ? "worst" : null,
    score,
    ...situationsOf(metric, situations),
  };
}

/** The other players with enough tries at a metric. */
export const peersOf = (key: string, others: PlayerNumbers[]): Peer[] =>
  others.flatMap((p) => {
    const m = p.metrics.find((x) => x.key === key);
    return m && enough(m) ? [{ steamId: p.steamId, name: p.name, mate: p.mate, value: m.value, samples: m.samples }] : [];
  });

export interface MatchNumbers {
  /** The numbers clearly below the others, the clearest first; when nothing is, at most one unmarked from the end. */
  worst: NumberRow[];
  best: NumberRow[];
  /** Everything else that could be compared, best standing first. */
  rest: NumberRow[];
  /** Something is beyond chance. */
  anyOut: boolean;
}

/**
 * The numbers panel: up to three numbers a side that stand out for certain. A
 * side without any gets the one nearest its end of the match, unmarked, and
 * only from the last 30%: an average number is never called weak or strong.
 * Plain counts are left out: they have no tries to weigh them by.
 */
export function numbersInMatch(metrics: ReportMetric[], others: PlayerNumbers[], options: Parameters<typeof numberRow>[2] = {}): MatchNumbers {
  const rows = metrics.flatMap((m) => (m.unit === "" ? [] : numberRow(m, others, options) ?? []));
  const pick = (side: "best" | "worst") => {
    const sign = side === "best" ? 1 : -1;
    const sure = rows.filter((r) => r.out === side).sort((a, b) => (b.score - a.score) * sign);
    if (sure.length > 0) return sure.slice(0, NUMBERS_SHOWN);
    // A number behind a costly situation is not the player's best side.
    return endRow(side === "best" ? rows.filter((r) => !r.costly) : rows, side, options.crowd);
  };
  const [worst, best] = [pick("worst"), pick("best")];
  const top = new Set([...worst, ...best]);
  return {
    worst,
    best,
    rest: rows.filter((r) => !top.has(r)).sort((a, b) => b.standing.beats - a.standing.beats),
    anyOut: rows.some((r) => r.out != null),
  };
}

/** The row nearest an end of the match among those that prove nothing; empty when none is near it. */
export function endRow<R extends { metric: Pick<NumberMetric, "key" | "unit">; standing: Standing | null; out: NumberRow["out"] }>(rows: R[], side: "best" | "worst", crowd = false): R[] {
  const sign = side === "best" ? 1 : -1;
  return rows
    .filter((r) => r.out == null && r.metric.unit !== "" && !UNJUDGED_METRICS.has(r.metric.key) && r.standing && (crowd || !isCrowdTie(r.standing)) && isNearEnd(r.standing, side, side === "best" ? BEST_SHARE : END_SHARE))
    .sort((a, b) => (b.standing!.beats - a.standing!.beats) * sign)
    .slice(0, 1);
}
