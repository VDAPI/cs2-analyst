/**
 * Friends ranking (S25): the player and their friends ordered by one progress
 * metric over each one's latest matches. Report metrics are judged on summed
 * counts (aggregateWindow), like the progress page, so a 3-match player and a
 * 10-match player are compared on the same rule. `buildBoard` ranks every
 * metric at once, so the page switches metrics in the browser. Pure, covered
 * by `npm run test:social`.
 */
import { MIN_METRIC_SAMPLES } from "@/lib/findings/report";
import {
  PROGRESS_METRIC_KEYS,
  aggregateWindow,
  progressMetric,
  type Direction,
  type MatchInput,
  type MetricValue,
  type ProgressMetricDef,
  type ProgressMetricKey,
} from "@/lib/progress/metrics";

/** Latest matches of each player that count. */
export const RANKING_WINDOW = 10;
/** Fewer analysed matches than this → listed, but without a place. */
export const MIN_RANKING_MATCHES = 3;
/**
 * Tries behind a percentage before it gives a place: 3 of 5 is no better than
 * 2 of 5. Challenges judge one match, so they keep MIN_METRIC_SAMPLES.
 */
export const MIN_RANKING_TRIES = 20;
/** Most friends per player (keeps the ranking query bounded). */
export const MAX_FRIENDS = 50;

/** Order of the metric picker. A key the progress metrics no longer have is skipped. */
const METRIC_ORDER: string[] = [
  "rating",
  "adr",
  "serious",
  "moving_first",
  "kd",
  "kill_hs",
  "first_bullet",
  "crosshair",
  "flash_blind",
  "traded_deaths",
  "opening",
];
/** Metrics offered in the ranking picker; the first is the default. */
export const RANKING_METRICS: ProgressMetricKey[] = METRIC_ORDER.flatMap((k) => PROGRESS_METRIC_KEYS.filter((x) => x === k));

export function isRankingMetric(v: unknown): v is ProgressMetricKey {
  return typeof v === "string" && (RANKING_METRICS as string[]).includes(v);
}

/** A rate or a median: judged from MIN_METRIC_SAMPLES tries. Averages per match have no such limit. */
export const needsTries = (def: Pick<ProgressMetricDef, "unit">) => def.unit !== "";

/**
 * Enough tries to judge a rate or a median (the report's MIN_METRIC_SAMPLES):
 * one flash or one opening duel must not win a ranking or a challenge. HS% of
 * kills carries its matches as samples, so its tries are the kills.
 */
export function enoughTries(def: ProgressMetricDef, v: MetricValue | undefined, matches: MatchInput[], min = MIN_METRIC_SAMPLES): v is MetricValue & { value: number } {
  if (v?.value == null) return false;
  if (!needsTries(def)) return true;
  const tries = def.key === "kill_hs" ? matches.reduce((s, m) => s + m.player.kills, 0) : v.samples;
  return tries >= min;
}

/** Tries a place in this metric needs, null where only matches count. */
export const rankingTries = (def: Pick<ProgressMetricDef, "unit">): number | null =>
  !needsTries(def) ? null : def.unit === "%" ? MIN_RANKING_TRIES : MIN_METRIC_SAMPLES;

export interface RankingPlayer {
  userId: string;
  name: string;
  isMe: boolean;
  /** Steam or FACEIT is linked; without it others never see the player's matches. */
  linked?: boolean;
  /** Oldest → newest or newest → oldest; only the latest RANKING_WINDOW by date are used. */
  matches: MatchInput[];
}

/** Why a player has no place: no linked account, too few matches, too few tries of this metric. */
export type RowState = "ranked" | "unlinked" | "matches" | "samples";

export interface RankingRow {
  userId: string;
  name: string;
  isMe: boolean;
  /** 1-based; ties share a place ("1, 1, 3"); null = no place (see `state`). */
  rank: number | null;
  /** Null without a place: a number from too few tries is not shown. */
  value: number | null;
  /** Matches in the window. */
  matches: number;
  state: RowState;
}

type Aggregated = Omit<RankingRow, "rank" | "value" | "state"> & {
  linked: boolean;
  window: MatchInput[];
  values: Record<ProgressMetricKey, MetricValue> | null;
};

function aggregatePlayer(p: RankingPlayer): Aggregated {
  const window = [...p.matches].sort((a, b) => b.date.localeCompare(a.date)).slice(0, RANKING_WINDOW);
  return {
    userId: p.userId,
    name: p.name,
    isMe: p.isMe,
    linked: p.linked ?? true,
    matches: window.length,
    window,
    values: window.length > 0 ? aggregateWindow(window) : null,
  };
}

function rankAggregated(players: Aggregated[], metric: ProgressMetricKey): RankingRow[] {
  const def = progressMetric(metric);
  const higher = def?.direction !== "lower";
  const rows = players.map((p): Omit<RankingRow, "rank"> => {
    const v = p.values?.[metric];
    const base = { userId: p.userId, name: p.name, isMe: p.isMe, matches: p.matches };
    if (p.matches < MIN_RANKING_MATCHES) return { ...base, value: null, state: p.linked ? "matches" : "unlinked" };
    // Scoreboard metrics count matches: a value from 1 of 10 matches is not an average of 10.
    if (!def || !enoughTries(def, v, p.window, rankingTries(def) ?? 0) || (def.source === "core" && v.samples < MIN_RANKING_MATCHES)) {
      return { ...base, value: null, state: "samples" };
    }
    return { ...base, value: v.value, state: "ranked" };
  });
  const ranked = rows
    .filter((r) => r.value != null)
    .sort((a, b) => (higher ? b.value! - a.value! : a.value! - b.value!) || a.name.localeCompare(b.name));
  const unranked = rows.filter((r) => r.value == null).sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));

  const out: RankingRow[] = [];
  ranked.forEach((r, i) => {
    const prev = out[i - 1];
    out.push({ ...r, rank: prev && prev.value === r.value ? prev.rank : i + 1 });
  });
  for (const r of unranked) out.push({ ...r, rank: null });
  return out;
}

export function rankPlayers(players: RankingPlayer[], metric: ProgressMetricKey): RankingRow[] {
  return rankAggregated(players.map(aggregatePlayer), metric);
}

/** The player's place against the others. */
export interface Place {
  rank: number;
  of: number;
  /** Behind: the change that catches the next place up. Leading: the lead over the next player. Null when everyone ties. */
  gap: { kind: "behind" | "lead"; to: number; delta: number } | null;
}

/** Null without a place, or with nobody to compare with (a place "1/1" says nothing). */
export function myPlace(rows: RankingRow[]): Place | null {
  const ranked = rows.filter((r) => r.rank != null);
  const me = ranked.find((r) => r.isMe);
  if (!me || ranked.length < 2) return null;
  const above = ranked.filter((r) => r.rank! < me.rank!).at(-1);
  const below = ranked.find((r) => r.rank! > me.rank!);
  // Sharing the first place is no lead.
  const shared = ranked.some((r) => !r.isMe && r.rank === me.rank);
  const gap = above
    ? { kind: "behind" as const, to: above.rank!, delta: above.value! - me.value! }
    : below && !shared
      ? { kind: "lead" as const, to: below.rank!, delta: Math.abs(me.value! - below.value!) }
      : null;
  return { rank: me.rank!, of: ranked.length, gap };
}

/** Margins of the distance axis, % of its width. */
const AXIS_MIN = 8;
const AXIS_MAX = 92;

/** The least the axis spans, so 1.36 and 1.35 stand side by side; metrics without a span of their own take their unit's. */
const AXIS_SPAN: Record<string, number> = { rating: 0.3, kd: 0.3, adr: 20, serious: 1.5 };
const AXIS_SPAN_UNIT: Record<ProgressMetricDef["unit"], number> = { "": 1, "%": 20, ms: 100, "°": 4, s: 0.5, HP: 10, $: 100 };
export const axisSpan = ({ key, unit }: Pick<ProgressMetricDef, "key" | "unit">): number => AXIS_SPAN[key] ?? AXIS_SPAN_UNIT[unit];

/** Where each ranked row sits on an axis of at least `span` (%, better = further right); null without a place or a rival. */
export function axisPositions(rows: RankingRow[], direction: Direction, span: number): Array<number | null> {
  const values = rows.flatMap((r) => (r.value == null ? [] : [r.value]));
  if (values.length < 2) return rows.map(() => null);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const width = Math.max(high - low, span);
  const min = (low + high - width) / 2;
  return rows.map((r) => {
    if (r.value == null) return null;
    const share = (r.value - min) / width;
    return AXIS_MIN + (direction === "higher" ? share : 1 - share) * (AXIS_MAX - AXIS_MIN);
  });
}

export interface BoardMetric {
  key: ProgressMetricKey;
  unit: ProgressMetricDef["unit"];
  decimals: number;
  /** Tries a place needs, null where only matches count. */
  tries: number | null;
  place: Place | null;
  rows: Array<RankingRow & { pos: number | null }>;
}

/** The ranking of every metric; each player's window is aggregated once. */
export function buildBoard(players: RankingPlayer[]): BoardMetric[] {
  const aggregated = players.map(aggregatePlayer);
  return RANKING_METRICS.map((key) => {
    const def = progressMetric(key)!;
    const { unit, decimals, direction } = def;
    const rows = rankAggregated(aggregated, key);
    const pos = axisPositions(rows, direction, axisSpan(def));
    return { key, unit, decimals, tries: rankingTries(def), place: myPlace(rows), rows: rows.map((r, i) => ({ ...r, pos: pos[i] })) };
  });
}
