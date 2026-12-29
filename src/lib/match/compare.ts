/**
 * Two players side by side (/compare): which differences are real at this
 * sample, who won their duels, who played better in the matches they shared.
 *
 * A stat is a ratio (sum over matches / sum over matches), so matches of
 * different length weigh by their rounds, shots or duels. A difference counts
 * as real only past a 99% two-sided test. Pure (no DB), covered by
 * `npm run test:findings`.
 */
import { buildAxis, MIN_PEERS, type Axis } from "@/lib/findings/numbers";

/** One player's match, with the stored analyses; null = not analysed. */
export interface CompareMatch {
  rounds: number;
  kills: number;
  deaths: number;
  adr: number;
  utilityDamage: number;
  flashAssists: number;
  firstKills: number;
  firstDeaths: number;
  clutchWins: number;
  clutchAttempts: number;
  /** Costly situations (`buildSituations`). */
  costly: number | null;
  mech: { firstShots: number; firstShotsMoving: number; firstShotHits: number; hits: number; headHits: number } | null;
  aim: { crosshairSamples: number; crosshairMedianDeg: number | null; peeks: number; peeksWon: number } | null;
  tactics: { deaths: number; tradedDeaths: number; tradeChances: number; tradesMade: number } | null;
}

/** What the denominator counts; names the sample on screen. */
export type SampleNoun = "rounds" | "hits" | "shots" | "duels" | "peeks" | "deaths" | "chances" | "clutches";
/** "rate" = per round, "hp" = HP per round. */
export type StatUnit = "%" | "°" | "rate" | "hp";

interface StatDef {
  key: string;
  unit: StatUnit;
  /** Decimals on screen. */
  digits: number;
  noun: SampleNoun;
  better: "more" | "less";
  /**
   * share = at most one per try (a death per round), count = any number of
   * events, mean = a measured average (no event count behind it).
   */
  kind: "share" | "count" | "mean";
  /** Variance of one try, for kinds the ratio itself doesn't give. */
  variance?: (value: number) => number;
  /** [sum, tries] of one match; null = the match has no such data. */
  read: (m: CompareMatch) => [number, number] | null;
}

/** Damage of one player in one round spreads about this much (measured on real demos). */
const ROUND_DAMAGE_SD = 70;
/** HP of one grenade hit: utility damage comes in lumps of about this size. */
const GRENADE_HP = 20;

const perRound = (n: (m: CompareMatch) => number) => (m: CompareMatch): [number, number] => [n(m), m.rounds];

export const COMPARE_STATS = [
  { key: "kills", unit: "rate", digits: 2, noun: "rounds", better: "more", kind: "count", read: perRound((m) => m.kills) },
  { key: "deaths", unit: "rate", digits: 2, noun: "rounds", better: "less", kind: "share", read: perRound((m) => m.deaths) },
  { key: "adr", unit: "hp", digits: 1, noun: "rounds", better: "more", kind: "mean", variance: () => ROUND_DAMAGE_SD ** 2, read: perRound((m) => m.adr * m.rounds) },
  { key: "costly", unit: "rate", digits: 2, noun: "rounds", better: "less", kind: "count", read: (m) => (m.costly == null ? null : [m.costly, m.rounds]) },
  { key: "headshots", unit: "%", digits: 0, noun: "hits", better: "more", kind: "share", read: (m) => m.mech && [m.mech.headHits, m.mech.hits] },
  { key: "firstBullet", unit: "%", digits: 0, noun: "shots", better: "more", kind: "share", read: (m) => m.mech && [m.mech.firstShotHits, m.mech.firstShots] },
  { key: "moving", unit: "%", digits: 0, noun: "shots", better: "less", kind: "share", read: (m) => m.mech && [m.mech.firstShotsMoving, m.mech.firstShots] },
  { key: "crosshair", unit: "°", digits: 1, noun: "duels", better: "less", kind: "mean", variance: (v) => v ** 2, read: (m) => (m.aim?.crosshairMedianDeg == null ? null : [m.aim.crosshairMedianDeg * m.aim.crosshairSamples, m.aim.crosshairSamples]) },
  { key: "peeks", unit: "%", digits: 0, noun: "peeks", better: "more", kind: "share", read: (m) => m.aim && [m.aim.peeksWon, m.aim.peeks] },
  { key: "firstKill", unit: "%", digits: 0, noun: "rounds", better: "more", kind: "share", read: perRound((m) => m.firstKills) },
  { key: "firstDeath", unit: "%", digits: 0, noun: "rounds", better: "less", kind: "share", read: perRound((m) => m.firstDeaths) },
  { key: "trades", unit: "%", digits: 0, noun: "chances", better: "more", kind: "share", read: (m) => m.tactics && [m.tactics.tradesMade, m.tactics.tradeChances] },
  { key: "traded", unit: "%", digits: 0, noun: "deaths", better: "more", kind: "share", read: (m) => m.tactics && [m.tactics.tradedDeaths, m.tactics.deaths] },
  // Matches parsed before attempts were stored have wins but no attempts.
  { key: "clutches", unit: "%", digits: 0, noun: "clutches", better: "more", kind: "share", read: (m) => (m.clutchAttempts === 0 && m.clutchWins > 0 ? null : [m.clutchWins, m.clutchAttempts]) },
  { key: "utilityDamage", unit: "hp", digits: 1, noun: "rounds", better: "more", kind: "mean", variance: (v) => GRENADE_HP * v, read: perRound((m) => m.utilityDamage) },
  { key: "flashAssists", unit: "rate", digits: 2, noun: "rounds", better: "more", kind: "count", read: perRound((m) => m.flashAssists) },
] as const satisfies readonly StatDef[];

export type CompareStatKey = (typeof COMPARE_STATS)[number]["key"];

/** 99%, two-sided. */
export const Z_CERTAIN = 2.576;
/** 80% chance that a difference that holds passes the test ("certain after N matches"). */
const Z_POWER = 0.84;
/** Fewer tries than this on either side: never judged, shown as "3/6". */
export const MIN_TRIES = 10;
/** Fewer events than this between them: equal numbers prove nothing yet. */
const MIN_EVENTS = 10;
/**
 * Close enough to call similar: within 10% of the larger value; percentages
 * within 5 points, unless that is a big part of a small one (3% against 8%).
 */
const SIMILAR_SHARE = 0.1;
const SIMILAR_POINTS = 0.05;
const SIMILAR_PERCENT_SHARE = 0.25;
/** From this many matches each, the spread between matches is measured, not assumed. */
const MIN_CLUSTERS = 5;
/** "Certain after N matches" further away than this helps nobody. */
const MAX_MATCHES_NEEDED = 50;

export interface StatSide {
  /** null = no tries at all. Shares are 0–1. */
  value: number | null;
  sum: number;
  tries: number;
}

/** Whose group the row belongs to: a or b is better for certain, or neither. */
export type StatGroup = "a" | "b" | "similar" | "unsure";

export interface CompareRow {
  key: CompareStatKey;
  unit: StatUnit;
  digits: number;
  noun: SampleNoun;
  kind: StatDef["kind"];
  a: StatSide;
  b: StatSide;
  group: StatGroup;
  /** Test statistic, 0 when there are too few tries. */
  z: number;
  /** Matches with this stat of the player who has fewer of them. */
  matches: number;
  /** Matches per player after which the difference would be certain if it holds. */
  matchesNeeded: number | null;
}

/** Squared error of a ratio from how much the matches differ (0 = too few matches to tell). */
function clusterVariance(points: [number, number][], ratio: number, tries: number): number {
  const m = points.length;
  if (m < MIN_CLUSTERS) return 0;
  const spread = points.reduce((s, [sum, n]) => s + (sum - ratio * n) ** 2, 0);
  return (spread * m) / ((m - 1) * tries ** 2);
}

function compareStat(def: StatDef & { key: CompareStatKey }, a: CompareMatch[], b: CompareMatch[]): CompareRow {
  const side = (matches: CompareMatch[]) => {
    const points = matches.map(def.read).filter((p): p is [number, number] => p != null && p[1] > 0);
    const sum = points.reduce((s, p) => s + p[0], 0);
    const tries = points.reduce((s, p) => s + p[1], 0);
    return { points, sum, tries, value: tries > 0 ? sum / tries : null };
  };
  const A = side(a);
  const B = side(b);
  const strip = ({ sum, tries, value }: typeof A): StatSide => ({ sum, tries, value });
  const row: CompareRow = {
    key: def.key, unit: def.unit, digits: def.digits, noun: def.noun, kind: def.kind,
    a: strip(A), b: strip(B), group: "unsure", z: 0, matches: Math.min(A.points.length, B.points.length), matchesNeeded: null,
  };
  if (A.value == null || B.value == null || A.tries < MIN_TRIES || B.tries < MIN_TRIES) return row;

  const diff = Math.abs(A.value - B.value);
  const pooled = (A.sum + B.sum) / (A.tries + B.tries);
  const inverse = 1 / A.tries + 1 / B.tries;
  const variance = def.variance?.(pooled) ?? (def.kind === "share" ? pooled * (1 - pooled) : pooled);
  const error = Math.sqrt(
    Math.max(
      variance * inverse,
      clusterVariance(A.points, A.value, A.tries) + clusterVariance(B.points, B.value, B.tries)
    )
  );
  // Whole events: half an event less, so a handful of them can't look certain.
  const correction = def.kind === "mean" ? 0 : inverse / 2;
  row.z = error > 0 ? Math.max(0, diff - correction) / error : 0;

  const larger = Math.max(A.value, B.value);
  const close = diff <= (def.unit === "%" ? Math.min(SIMILAR_POINTS, SIMILAR_PERCENT_SHARE * larger) : SIMILAR_SHARE * larger);
  if (row.z >= Z_CERTAIN) row.group = A.value > B.value === (def.better === "more") ? "a" : "b";
  else if (close && (def.kind === "mean" || A.sum + B.sum >= MIN_EVENTS)) row.group = "similar";
  else if (diff > 0) {
    const needed = Math.max(row.matches + 1, Math.ceil(row.matches * ((Z_CERTAIN + Z_POWER) / (diff / error)) ** 2));
    row.matchesNeeded = needed <= MAX_MATCHES_NEEDED ? needed : null;
  }
  return row;
}

export interface CompareAxis extends Axis {
  /** The second player; the first one is `me`. */
  rival: number;
}

/** What an axis counts in, so its own rounding keeps the decimals the screen shows. */
const axisScale = (row: Pick<CompareRow, "unit" | "digits">) => (row.unit === "%" ? 100 : 10 ** row.digits);
/** A value of a `compareAxis` back in the stat's own numbers (shares 0–1). */
export const fromAxis = (row: Pick<CompareRow, "unit" | "digits">, value: number) => value / axisScale(row);

/**
 * Both players among everyone else in their matches: a gap means little until
 * the spread of other players is next to it. Null when there are too few others.
 */
export function compareAxis(row: CompareRow, crowd: CompareMatch[][]): CompareAxis | null {
  const def = COMPARE_STATS.find((d) => d.key === row.key);
  if (!def || row.a.value == null || row.b.value == null || row.a.tries < MIN_TRIES || row.b.tries < MIN_TRIES) return null;
  const peer = (value: number, steamId: string) => ({ steamId, name: "", mate: false, value: value * axisScale(row), samples: 0 });
  const others = crowd.flatMap((matches, i) => {
    const points = matches.map((m) => def.read(m)).filter((p): p is [number, number] => p != null);
    const tries = points.reduce((s, p) => s + p[1], 0);
    return tries < MIN_TRIES ? [] : [peer(points.reduce((s, p) => s + p[0], 0) / tries, String(i))];
  });
  if (others.length < MIN_PEERS) return null;
  const direction = def.better === "less" ? "lower" : "higher";
  const own = (value: number) => value * axisScale(row);
  // The middle is of the others alone, so neither player pulls it to himself.
  const middle = buildAxis(null, others, direction).median.value;
  const { me, others: dots } = buildAxis(own(row.a.value), [...others, peer(row.b.value, "b"), { ...peer(0, "middle"), value: middle }], direction);
  const at = (steamId: string) => dots.find((d) => d.steamId === steamId)!.pos;
  return { me, others: dots.filter((d) => d.steamId !== "b" && d.steamId !== "middle"), median: { value: middle, pos: at("middle") }, pro: null, rival: at("b") };
}

/** Every stat, the clearest difference first. */
export function compareStats(a: CompareMatch[], b: CompareMatch[]): CompareRow[] {
  return COMPARE_STATS.map((def) => compareStat(def, a, b)).sort(
    (x, y) => y.z - x.z || y.a.tries + y.b.tries - (x.a.tries + x.b.tries)
  );
}

// ─── Matches they shared ─────────────────────────────────

export type Side = "a" | "b";

export interface SharedLine {
  rating: number;
  kills: number;
  deaths: number;
}

export interface SharedMatch {
  a: SharedLine;
  b: SharedLine;
  opponents: boolean;
  /** Kills on each other; only meaningful for opponents. */
  duels: { a: number; b: number };
}

/** Ratings closer than this are the same game. */
const BETTER_RATING = 0.15;

/** Who played better in a match: a clearly higher rating and a K/D that agrees. */
export function betterInMatch(m: Pick<SharedMatch, "a" | "b">): Side | null {
  const kd = (l: SharedLine) => l.kills / Math.max(1, l.deaths);
  const rating = m.a.rating - m.b.rating;
  if (Math.abs(rating) < BETTER_RATING - 1e-9 || (kd(m.a) - kd(m.b)) * rating <= 0) return null;
  return rating > 0 ? "a" : "b";
}

export interface SharedSummary {
  matches: number;
  /** Any match on opposite teams: the duels lead the screen. */
  opponents: boolean;
  duels: { a: number; b: number };
  /** Matches each of them played better. */
  better: { a: number; b: number };
  winner: Side | null;
}

export function summarizeShared(shared: SharedMatch[]): SharedSummary {
  const against = shared.filter((m) => m.opponents);
  const count = (side: Side) => shared.filter((m) => betterInMatch(m) === side).length;
  const better = { a: count("a"), b: count("b") };
  // A lead over one match of many says little about who is better.
  const leads = (side: Side) => better[side] > better[side === "a" ? "b" : "a"] && better[side] * 2 >= shared.length;
  return {
    matches: shared.length,
    opponents: against.length > 0,
    duels: {
      a: against.reduce((s, m) => s + m.duels.a, 0),
      b: against.reduce((s, m) => s + m.duels.b, 0),
    },
    better,
    winner: leads("a") ? "a" : leads("b") ? "b" : null,
  };
}
