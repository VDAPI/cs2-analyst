/**
 * "Ty vs pro" (/play-like-pro): the differences that matter, their order and
 * the numbers behind the bars and the positions map. Pure, covered by
 * `npm run test:roles`.
 *
 * Every comparison needs a measured norm. The reference estimates
 * (norms/reference.ts) are never used here: without pro demos the screen
 * compares with the player's rank, or says there is no data.
 */
import {
  canJudge,
  isRolePool,
  METRIC_DIRECTION,
  MIN_NORM_N,
  MIN_ROLE_VERDICT_N,
  MIN_VERDICT_N,
  sampleKey,
  summarize,
  type MetricDirection,
  type NormContext,
  type NormStats,
  type NormTable,
  type Situation,
} from "@/lib/norms/norms";
import { METRIC_GROUPS, METRIC_UNIT } from "@/lib/norms/view";
import type { SideProfile } from "./roles";
import { PROFILE_FIELDS, profileValues, type ProfileKey } from "./view";

/** Fewer matches than this behind a value, yours or the other player's: it isn't shown as a value and nothing is judged. */
export const MIN_VS_MATCHES = 3;
/** Fewer than this (yours or the picked player's): the value is shown, but nothing is called better or worse. */
export const MIN_JUDGED_MATCHES = 5;
/** How many differences the screen shows. */
export const MAX_DIFFS = 5;

export type Medians = Record<string, { value: number; matches: number }>;

// ─── Norms ───────────────────────────────────────────────

export interface VsNorm {
  p25: number;
  p50: number;
  p75: number;
  n: number;
  pool: string;
  /** The map the norm was measured on, or "all". */
  map: string;
  /** Enough samples behind this metric to call a value better or worse; with fewer only the median is shown. */
  judged: boolean;
}

/**
 * Whether a norm may judge its metric: MIN_VERDICT_N player-matches in the
 * very cell shown. A role pool needs MIN_ROLE_VERDICT_N of its own; both kinds
 * of pro norm also need what the report asks for (`canJudge`), so the two
 * screens never disagree.
 */
function mayJudge(table: NormTable, norm: Pick<VsNorm, "n" | "pool">, metric: string, ctx: NormContext): boolean {
  if (isRolePool(norm.pool)) return norm.n >= MIN_ROLE_VERDICT_N && canJudge(table, metric, ctx);
  return norm.n >= MIN_VERDICT_N && (norm.pool !== "pro" || canJudge(table, metric, ctx));
}

/** The first pool with enough samples (each on the map first, then on every map). */
export function vsNorm(table: NormTable, pools: string[], metric: string, ctx: NormContext): VsNorm | null {
  for (const pool of pools) {
    const row = table.get(pool, metric, ctx);
    if (row) return { p25: row.p25, p50: row.p50, p75: row.p75, n: row.n, pool: row.pool, map: row.map, judged: mayJudge(table, row, metric, ctx) };
  }
  return null;
}

/** Every metric the screens list. */
export const listedMetrics = (): string[] =>
  METRIC_GROUPS.flatMap((g) => g.metrics).filter((m) => m in METRIC_DIRECTION);

/**
 * The pool that may name the comparison: the role's pool once it covers at
 * least half of the metrics the wider pool covers, otherwise the wider pool.
 * So the button never says "Pro (entry)" over numbers of every pro.
 */
export function mainPool(table: NormTable, pools: string[], ctx: NormContext): string | null {
  const metrics = listedMetrics();
  const covered = pools.map((p) => metrics.filter((m) => table.get(p, m, ctx) != null).length);
  const best = Math.max(0, ...covered);
  if (best === 0) return null;
  return pools.find((_, i) => covered[i] * 2 >= best) ?? null;
}

/** Whether most of the pool's norms come from the asked map ("all" is always itself). */
export function poolOnMap(table: NormTable, pool: string, ctx: NormContext): boolean {
  if (!ctx.map || ctx.map === "all") return true;
  const rows = listedMetrics().map((m) => table.get(pool, m, ctx)).filter((r) => r != null);
  return rows.length > 0 && rows.filter((r) => r.map === ctx.map).length * 2 >= rows.length;
}

/**
 * Player-matches behind a pool on this map and side: the biggest sample of its
 * stored norms, so the header can't claim more than the table shows (a live
 * count of matches counts one demo uploaded twice as two).
 */
export function poolSample(table: NormTable, pool: string, ctx: NormContext): number {
  const map = poolOnMap(table, pool, ctx) ? (ctx.map ?? "all") : "all";
  return Math.max(0, ...listedMetrics().map((m) => table.get(pool, m, { ...ctx, map })?.n ?? 0));
}

// ─── Comparison ──────────────────────────────────────────

/** A norm where most players share one value still needs some tolerance, per unit. */
const MIN_SPREAD: Record<string, number> = { "%": 4, ms: 10, "°": 0.5, s: 0.1, HP: 1, $: 25, "": 0.5 };

/** Half of the norm's middle 50%: one unit of difference on this screen. */
export const spreadOf = (norm: Pick<VsNorm, "p25" | "p75">, unit: string): number =>
  Math.max(Math.abs(norm.p75 - norm.p25) / 2, MIN_SPREAD[unit] ?? 1);

export interface VsRow {
  key: string;
  metric: string;
  situation: Situation;
  unit: string;
  direction: MetricDirection;
  you: number | null;
  /** The player's matches behind `you`. */
  matches: number;
  /** The norm's median, or the chosen pro's own median. */
  them: number | null;
  norm: VsNorm | null;
  /** Difference in spreads, positive = better; null without a norm or with too few matches. */
  gap: number | null;
  /** Where the value stands, whatever the sample; "within" = less than MIN_SPREAD outside the norm's middle half, or one spread from the chosen player. */
  stands: Verdict | null;
  /** `stands` once the norm (`VsNorm.judged`) and the matches (MIN_JUDGED_MATCHES) are enough to say so: the only thing that may colour a value. */
  verdict: Verdict | null;
}

export type Verdict = "better" | "within" | "worse";

/**
 * One metric: you against the norm's median, or against one pro (`player`)
 * with the norm's spread as the tolerance, so a single point more or less
 * than that pro never reads as a mistake. Both need MIN_VS_MATCHES matches.
 */
export function vsRow(
  { metric, situation }: { metric: string; situation: Situation },
  you: Medians,
  norm: VsNorm | null,
  player: Medians | null = null
): VsRow | null {
  const direction = METRIC_DIRECTION[metric];
  if (!direction) return null;
  const key = sampleKey(metric, situation);
  const unit = METRIC_UNIT[metric] ?? "";
  const mine = you[key] ?? null;
  const theirs = player?.[key];
  const them = player ? (theirs && theirs.matches >= MIN_VS_MATCHES ? theirs.value : null) : (norm?.p50 ?? null);
  let gap: number | null = null;
  let stands: Verdict | null = null;
  if (mine && mine.matches >= MIN_VS_MATCHES && them != null && norm) {
    gap = ((mine.value - them) / spreadOf(norm, unit)) * (direction === "higher" ? 1 : -1);
    if (gap === 0) gap = 0; // no -0
    const floor = MIN_SPREAD[unit] ?? 1;
    const outside = Math.max(norm.p25 - mine.value, mine.value - norm.p75);
    const within = player ? Math.abs(gap) <= 1 : outside < floor - 1e-9;
    stands = within ? "within" : gap > 0 ? "better" : "worse";
  }
  const enough = Math.min(mine?.matches ?? 0, player ? (theirs?.matches ?? 0) : Infinity) >= MIN_JUDGED_MATCHES;
  const verdict = norm?.judged && enough ? stands : null;
  return { key, metric, situation, unit, direction, you: mine?.value ?? null, matches: mine?.matches ?? 0, them, norm, gap, stands, verdict };
}

/** Fewer judged metrics than this: a small sample, so no headline number and differences without a verdict. */
export const MIN_SCORED = 3;

/**
 * The headline: how many judged metrics are at the comparison's level (inside
 * its middle half, or better). A norm where the middle half shares one value
 * (nobody jumps near an enemy) tells nobody apart, so it doesn't count.
 */
export function levelScore(rows: Array<VsRow | null>): { ok: number; of: number } | null {
  const judged = rows.filter((r) => r?.verdict != null && r.norm?.p25 !== r.norm?.p75);
  if (judged.length < MIN_SCORED) return null;
  return { ok: judged.filter((r) => r?.verdict !== "worse").length, of: judged.length };
}

/** On a small sample (no headline number) no single row says better or worse either. */
export const withoutVerdicts = <R extends VsRow | null>(rows: R[], thin: boolean): R[] => (thin ? rows.map((r) => r && { ...r, verdict: null }) : rows);

/**
 * The biggest shortfalls, largest first; one row per metric (its worst
 * situation). Only real ones: a value inside the norm never fills the list.
 * On a small sample (`thin`, no headline number) nobody can say what is worse,
 * so the biggest deviations either way are listed.
 */
export function topDifferences(rows: Array<VsRow | null>, { thin = false, max = MAX_DIFFS }: { thin?: boolean; max?: number } = {}): VsRow[] {
  const seen = new Set<string>();
  return rows
    .filter((r): r is VsRow => r?.gap != null && (thin ? r.stands !== "within" : r.verdict === "worse"))
    .sort((a, b) => Math.abs(b.gap!) - Math.abs(a.gap!) || a.key.localeCompare(b.key))
    .filter((r) => !seen.has(r.metric) && seen.add(r.metric))
    .slice(0, max);
}

export interface DiffBar {
  /** Percent of the track, 0 = far worse, 100 = far better. */
  you: number;
  them: number;
  bandFrom: number;
  bandTo: number;
}

/** Shortfalls only: the norm sits right of the middle. With better values in the list both ways need the same room. */
const THEM_AT = 66;
const THEM_AT_BOTH = 50;
const YOU_MIN = 3;
/** Beyond this many spreads the dot stays at the edge. */
const MAX_GAP = 9;

/** One scale for every bar in the list, so a longer distance is a bigger difference. */
export function diffBars(rows: VsRow[]): DiffBar[] {
  const widest = Math.min(MAX_GAP, Math.max(3, ...rows.map((r) => Math.abs(r.gap ?? 0))));
  const middle = rows.some((r) => (r.gap ?? 0) > 0) ? THEM_AT_BOTH : THEM_AT;
  const step = (middle - YOU_MIN) / widest;
  const clamp = (x: number) => Math.round(Math.min(98, Math.max(YOU_MIN, x)) * 10) / 10;
  return rows.map((r) => {
    const at = (v: number) =>
      clamp(middle + step * ((v - r.them!) / spreadOf(r.norm!, r.unit)) * (r.direction === "higher" ? 1 : -1));
    const [a, b] = [at(r.norm!.p25), at(r.norm!.p75)];
    return { you: at(r.you!), them: middle, bandFrom: Math.min(a, b), bandTo: Math.max(a, b) };
  });
}

// ─── Timing and spacing ──────────────────────────────────

/** One side of one player-match; T and CT of the same match share `match`. */
export interface MatchProfile {
  /** The match, or match and player where several players are mixed. */
  match: string;
  profile: SideProfile;
}

export type ProfileMedians = Record<ProfileKey, number | null>;

/** T and CT of one match as one: counts summed, times and distance weighted by rounds, bombsite rounds from CT only. */
function mergedValues(sides: SideProfile[]): ProfileMedians {
  if (sides.length === 1) return profileValues(sides[0]);
  const sum = (of: (p: SideProfile) => number) => sides.reduce((n, p) => n + of(p), 0);
  const share = (n: number, all: number) => (all > 0 ? Math.round((n / all) * 100) : null);
  const byRounds = (of: (p: SideProfile) => number | null) => {
    const known = sides.filter((p) => of(p) != null && p.rounds > 0);
    const rounds = known.reduce((n, p) => n + p.rounds, 0);
    return rounds > 0 ? known.reduce((n, p) => n + of(p)! * p.rounds, 0) / rounds : null;
  };
  const ct = sides.find((p) => p.side === "CT");
  return {
    firstContact: share(sum((p) => p.firstContacts), sum((p) => p.rounds)),
    contactTime: byRounds((p) => p.contactTimeS),
    deathTime: byRounds((p) => p.deathTimeS),
    teamDistance: byRounds((p) => p.teamDistance),
    awpShare: share(sum((p) => p.awpKills), sum((p) => p.kills)),
    siteShare: ct ? profileValues(ct).siteShare : null,
  };
}

/** Every profile value, once per player-match, so two sides of a match never count as two results. */
function valuesPerMatch(rows: MatchProfile[]): Record<ProfileKey, number[]> {
  const matches = new Map<string, SideProfile[]>();
  for (const r of rows) matches.set(r.match, [...(matches.get(r.match) ?? []), r.profile]);
  const values = [...matches.values()].map(mergedValues);
  return Object.fromEntries(
    PROFILE_FIELDS.map((f) => [f.key, values.map((v) => v[f.key]).filter((x): x is number => x != null)])
  ) as Record<ProfileKey, number[]>;
}

/** Percentiles of each profile value over a pool; null under MIN_NORM_N player-matches. */
export function profileNorms(rows: MatchProfile[]): Record<ProfileKey, NormStats | null> {
  const values = valuesPerMatch(rows);
  const stats = (xs: number[]) => (xs.length >= MIN_NORM_N ? summarize(xs) : null);
  return Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, stats(values[f.key])])) as Record<ProfileKey, NormStats | null>;
}

/** One player's median of each profile value; null under MIN_VS_MATCHES matches. */
export function medianProfile(rows: MatchProfile[]): ProfileMedians {
  const values = valuesPerMatch(rows);
  const median = (xs: number[], unit: string) => {
    if (xs.length < MIN_VS_MATCHES) return null;
    const { p50 } = summarize(xs);
    return unit === "s" ? Math.round(p50 * 10) / 10 : Math.round(p50);
  };
  return Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, median(values[f.key], f.unit)])) as ProfileMedians;
}

export interface RoundMark {
  key: "contactTime" | "deathTime";
  seconds: number;
  /** Percent of the shared axis. */
  at: number;
}

/** First fight and death on one axis for everybody, earliest first; the end leaves room for the last label. */
export function roundAxis(people: Array<Record<ProfileKey, number | null> | null>): { end: number; lanes: RoundMark[][] } | null {
  const keys = ["contactTime", "deathTime"] as const;
  const latest = Math.max(0, ...people.flatMap((p) => keys.map((k) => p?.[k] ?? 0)));
  if (latest <= 0) return null;
  const end = Math.ceil((latest * 1.2) / 10) * 10;
  const lanes = people.map((p) =>
    keys
      .flatMap((key) => (p?.[key] != null ? [{ key, seconds: p[key], at: Math.round((p[key] / end) * 1000) / 10 }] : []))
      .sort((a, b) => a.seconds - b.seconds)
  );
  return { end, lanes };
}

// ─── Positions ───────────────────────────────────────────

export type Spot = [number, number, number];

/** Setup spots of one side of the comparison and how many matches (player-matches of a pool) they come from. */
export interface SpotSet {
  matches: number;
  spots: Spot[];
}

/** One side's spots; under MIN_VS_MATCHES matches there are none to show (`null`). */
export function spotSet(rows: MatchProfile[]): SpotSet | null {
  const matches = new Set(rows.map((r) => r.match)).size;
  const spots = rows.flatMap((r) => r.profile.spots);
  return matches >= MIN_VS_MATCHES && spots.length > 0 ? { matches, spots } : null;
}

export interface SpotArea {
  /** Callout, or null on maps without names yet. */
  place: string | null;
  x: number;
  y: number;
  /** Height: the floor on two-level maps. */
  z: number;
  /** Share of rounds (0–100) each side of the comparison set up here. */
  mine: number;
  them: number;
}

/** Spots without a callout within this many units share a circle. */
const AREA_RANGE = 500;

/**
 * Setup spots summed per callout: one circle per place, at a real spot
 * nearest the middle of the group (a mean could land inside a wall). A side
 * with too few matches (`null`) draws nothing.
 */
export function spotAreas(
  mineSet: SpotSet | null,
  themSet: SpotSet | null,
  placeOf: ((p: { x: number; y: number; z: number }) => string | null) | null,
  max = 6
): SpotArea[] {
  const mine = mineSet?.spots ?? [];
  const them = themSet?.spots ?? [];
  interface Group { place: string | null; spots: Spot[]; mine: number; them: number }
  const groups: Group[] = [];
  const add = (s: Spot, who: "mine" | "them") => {
    const place = placeOf?.({ x: s[0], y: s[1], z: s[2] }) ?? null;
    let g = groups.find((x) =>
      place != null
        ? x.place === place
        : x.place == null && Math.hypot(x.spots[0][0] - s[0], x.spots[0][1] - s[1], x.spots[0][2] - s[2]) <= AREA_RANGE
    );
    if (!g) groups.push((g = { place, spots: [], mine: 0, them: 0 }));
    g.spots.push(s);
    g[who]++;
  };
  for (const s of mine) add(s, "mine");
  for (const s of them) add(s, "them");
  const share = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
  return groups
    .map((g) => {
      const cx = g.spots.reduce((a, s) => a + s[0], 0) / g.spots.length;
      const cy = g.spots.reduce((a, s) => a + s[1], 0) / g.spots.length;
      let [at, best] = [g.spots[0], Infinity];
      for (const s of g.spots) {
        const d = Math.hypot(s[0] - cx, s[1] - cy);
        if (d < best) [at, best] = [s, d];
      }
      return { place: g.place, x: at[0], y: at[1], z: at[2], mine: share(g.mine, mine.length), them: share(g.them, them.length) };
    })
    .filter((a) => a.mine > 0 || a.them > 0)
    .sort((a, b) => Math.max(b.mine, b.them) - Math.max(a.mine, a.them))
    .slice(0, max);
}

// ─── Norms tab ───────────────────────────────────────────

/** Sections of the norms tab open on the first visit. */
export const OPEN_NORMS = 2;
/** Remembered beside the shut panels once the viewer has opened or shut a section. */
const NORMS_TOUCHED = "vspro.norms-touched";

/** Shut panels of the norms tab: the viewer's own choice, before that everything after the first two. */
export function normsPanels(saved: readonly string[], panels: readonly string[]): string[] {
  if (saved.includes(NORMS_TOUCHED)) return [...saved];
  return [...saved.filter((id) => !panels.includes(id)), NORMS_TOUCHED, ...panels.slice(OPEN_NORMS)];
}
