/**
 * One player over several matches: which causes keep coming back, where, on
 * which side, and how their rates compare with pros. Works on stored rows
 * only; the situations and causes are the report's own (`buildSituations`),
 * so a match counts the same here and there.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import type { Side } from "@/lib/utils/sideSplit";
import { compareStats, type CompareMatch } from "@/lib/match/compare";
import { METRIC_DIRECTION, type ProNorm } from "@/lib/norms/norms";
import { enough } from "./numbers";
import type { SideRound } from "./player-portrait";
import { playerMetrics, type AimSummary, type MechanicsSummary, type ReportMetric, type TacticsSummary, type UtilitySummary } from "./report";
import { isHiddenMetric, UNJUDGED_METRICS } from "./hidden";
import { causeWeight, CAUSES, type Cause } from "./causes";
import { buildSituations, type SituationKill, type SituationMatch } from "./situations";
import type { FindingView } from "./view";

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface HistoryKill extends SituationKill {
  victimName: string;
  attackerPos: Point;
  victimPos: Point;
}

export type HistoryFinding = Pick<
  FindingView,
  "id" | "type" | "steamId" | "roundNumber" | "tick" | "roundTime" | "costly" | "targetSteamId"
>;

export interface HistoryMatchInput {
  matchId: string;
  map: string;
  /** Kills carry positions here. */
  match: SituationMatch & { kills: HistoryKill[] };
  /** The player's findings, or null when the match has none built yet. */
  findings: HistoryFinding[] | null;
  /** The side the player was on in a round. */
  sideOf: (round: number) => Side;
  winners: Map<number, string>;
}

/** A costly situation of one of the matches. */
export interface HistorySituation {
  /** Index into the matches given. */
  match: number;
  key: string;
  round: number;
  side: Side;
  lost: boolean;
  death: boolean;
  /** Same scale as `Situation.roundTime` / `plantTime`, for `fmtRoundTime`. */
  time: number;
  plantTime: number | null;
  from: number;
  tick: number;
  to: number;
  /** Who the 2D clip should show next to the player. */
  target: string | null;
  /** The mistake a replay link opens on. */
  findingId: string;
  /** Where it happened; null when no kill in it says so. */
  pos: Point | null;
  causes: Cause[];
}

export interface CauseRow {
  cause: Cause;
  /** Situations with this cause per match. */
  counts: number[];
  total: number;
  deaths: number;
  /** Indexes into `PlayerHistory.situations`, newest match first, a match's in round order. */
  situations: number[];
}

export interface PlayerHistory {
  situations: HistorySituation[];
  /** Costly situations per match; null = the match's findings don't exist yet. */
  costly: Array<number | null>;
  /** Worst first: situations × weight, the report's own rule. */
  causes: CauseRow[];
}

/** A kill this long after the last mistake still tells where the player stood. */
const OWN_KILL_AFTER_S = 2;

/** `matches` oldest first. */
export function buildPlayerHistory(matches: HistoryMatchInput[], steamId: string): PlayerHistory {
  const situations: HistorySituation[] = [];
  const costly = matches.map((m, match): number | null => {
    if (!m.findings) return null;
    const found = buildSituations(m.findings, m.match, steamId).costly;
    for (const s of found) {
      const side = m.sideOf(s.round);
      const known = s.findings.find((f) => f.costly && f.targetSteamId) ?? s.findings.find((f) => f.costly) ?? s.findings[0];
      situations.push({
        match,
        key: s.key,
        round: s.round,
        side,
        lost: m.winners.get(s.round) !== side,
        death: s.death != null,
        time: s.roundTime,
        plantTime: s.plantTime,
        from: s.from,
        tick: s.tick,
        to: s.to,
        target: s.death?.attackerSteamId ?? known.targetSteamId,
        findingId: known.id,
        pos: positionOf(m.match, s, steamId),
        causes: s.causes,
      });
    }
    return found.length;
  });

  const causes = CAUSES.map((cause): CauseRow => {
    const idx = situations.flatMap((s, i) => (s.causes.includes(cause) ? [i] : []));
    return {
      cause,
      counts: matches.map((_, m) => idx.filter((i) => situations[i].match === m).length),
      total: idx.length,
      deaths: idx.filter((i) => situations[i].death).length,
      situations: idx.sort((a, b) => situations[b].match - situations[a].match || a - b),
    };
  })
    .filter((r) => r.total > 0)
    .sort(
      (a, b) =>
        b.total * causeWeight(b.cause) - a.total * causeWeight(a.cause) || CAUSES.indexOf(a.cause) - CAUSES.indexOf(b.cause)
    );
  return { situations, costly, causes };
}

/** Where the player died, else where they stood when they got a kill in it. */
function positionOf(
  match: { tickRate: number; kills: HistoryKill[] },
  s: { round: number; from: number; to: number; death: { tick: number } | null },
  steamId: string
): Point | null {
  if (s.death) {
    const at = s.death.tick;
    return match.kills.find((k) => k.victimSteamId === steamId && k.tick === at && k.roundNumber === s.round)?.victimPos ?? null;
  }
  const until = s.to + OWN_KILL_AFTER_S * match.tickRate;
  return (
    match.kills.find((k) => k.attackerSteamId === steamId && k.roundNumber === s.round && k.tick >= s.from && k.tick <= until)
      ?.attackerPos ?? null
  );
}

export interface MapShare {
  map: string;
  count: number;
  matches: number;
  perMatch: number;
}

/**
 * Situations per map, the map to look at first in front. Judged per match, not
 * by the sum (the most played map would always win); one match on a map is a
 * weak sign, so maps with two or more come first.
 */
export function mapShares(situations: Array<Pick<HistorySituation, "match">>, maps: Array<string | null>): MapShare[] {
  const out = new Map<string, MapShare>();
  for (const map of maps) {
    if (!map) continue;
    const row = out.get(map) ?? { map, count: 0, matches: 0, perMatch: 0 };
    row.matches++;
    out.set(map, row);
  }
  for (const s of situations) {
    const row = out.get(maps[s.match] ?? "");
    if (row) row.count++;
  }
  return [...out.values()]
    .filter((r) => r.count > 0)
    .map((r) => ({ ...r, perMatch: r.count / r.matches }))
    .sort((a, b) => Number(b.matches > 1) - Number(a.matches > 1) || b.perMatch - a.perMatch || b.count - a.count);
}

// ─── The weaker side ─────────────────────────────────────

const NO_STATS: Omit<CompareMatch, "aim"> = {
  rounds: 0, kills: 0, deaths: 0, adr: 0, utilityDamage: 0, flashAssists: 0, firstKills: 0, firstDeaths: 0,
  clutchWins: 0, clutchAttempts: 0, costly: null, mech: null, tactics: null,
};

/**
 * The side the player clearly loses more duels on: the share won (kills out of
 * kills and deaths) on CT against T, by the comparison screen's own test. Null
 * when the difference could be chance. `matches` = rounds of each match.
 */
export function weakerSide(matches: Array<Array<Pick<SideRound, "side" | "frags" | "deaths">>>): Side | null {
  const duels = (side: Side) =>
    matches.map((rounds): CompareMatch => {
      const mine = rounds.filter((r) => r.side === side);
      const [kills, deaths] = [mine.reduce((s, r) => s + r.frags.length, 0), mine.reduce((s, r) => s + r.deaths, 0)];
      return { ...NO_STATS, aim: { crosshairSamples: 0, crosshairMedianDeg: null, peeks: kills + deaths, peeksWon: kills } };
    });
  const group = compareStats(duels("CT"), duels("T")).find((r) => r.key === "peeks")?.group;
  return group === "a" ? "T" : group === "b" ? "CT" : null;
}

// ─── Rates against pros ──────────────────────────────────

export interface RateInput {
  mech: MechanicsSummary | null;
  aim: AimSummary | null;
  tactics: TacticsSummary | null;
  utility: UtilitySummary | null;
}

/**
 * The report's percentage metrics as "how many out of how many", over any
 * number of matches (the sums of `aggregate*` in src/lib/progress/metrics.ts).
 */
export const RATE_PARTS = {
  moving_first: ({ mech }) => mech && [mech.firstShotsMoving, mech.firstShots],
  first_bullet: ({ mech }) => mech && [mech.firstShotHits, mech.firstShots],
  hs: ({ mech }) => mech && [mech.headHits, mech.hits],
  spray: ({ aim }) => aim && [aim.sprayHits, aim.sprayBullets],
  preaim: ({ aim }) => aim && [aim.preaims, aim.flicks + aim.trackings + aim.preaims],
  overflick: ({ aim }) => aim && [aim.overflicks, aim.flicks + aim.overflicks],
  dry_peek: ({ aim }) => aim && [aim.dryPeeksLost, aim.dryPeeks],
  traded_deaths: ({ tactics }) => tactics && [tactics.tradedDeaths, tactics.deaths],
  trades: ({ tactics }) => tactics && [tactics.tradesMade, tactics.tradeChances],
  opening: ({ tactics }) => tactics && [tactics.openingWins, tactics.openingDuels],
  same_spot: ({ tactics }) => tactics && [tactics.sameSpotRounds, tactics.anchorRounds],
  flash_follow: ({ utility }) => utility && [utility.flashesFollowed, utility.flashesBlinding],
  smoke_wasted: ({ utility }) => utility && [utility.smokesVoid, utility.smokes],
} satisfies Record<string, (i: RateInput) => [number, number] | null>;
export type RateKey = keyof typeof RATE_PARTS;

/** The rate that measures a cause, where one does. */
export const CAUSE_RATE: Partial<Record<Cause, RateKey>> = {
  alone: "traded_deaths",
  missedTrade: "trades",
  movingShot: "moving_first",
  spray: "spray",
  dryPeek: "dry_peek",
  flash: "flash_follow",
  smoke: "smoke_wasted",
  position: "same_spot",
};

export interface RateRow {
  key: RateKey;
  hits: number;
  of: number;
  pct: number;
  /** The pro median, same unit (percent). */
  pro: number;
  measured: boolean;
  /** Distance from the pro median in pro spreads; above 0 = the better side of it. */
  score: number;
}

/** Fewer attempts than this and a percentage is luck. */
export const MIN_RATE_SAMPLES = 8;

export function rateRows(input: RateInput, normOf: (key: RateKey) => ProNorm | null): RateRow[] {
  return (Object.keys(RATE_PARTS) as RateKey[]).flatMap((key): RateRow[] => {
    // Unreliable measurements, and facts that are neither good nor bad, are not compared.
    if (isHiddenMetric(key) || UNJUDGED_METRICS.has(key)) return [];
    const parts = RATE_PARTS[key](input);
    const norm = normOf(key);
    if (!parts || !norm || parts[1] < MIN_RATE_SAMPLES) return [];
    const [hits, of] = parts;
    const pct = (hits / of) * 100;
    const better = (pct - norm.p50) * (METRIC_DIRECTION[key] === "lower" ? -1 : 1);
    return [{ key, hits, of, pct, pro: norm.p50, measured: norm.source === "pro", score: better / Math.max(1, norm.p75 - norm.p25) }];
  });
}

// ─── From a number to a match ────────────────────────────

export interface WorstMatch {
  /** Index into the matches given. */
  match: number;
  metric: ReportMetric;
  /** The screen that lists the metric: shooting and aim have their own, the rest is in the report. */
  screen: "mechanics" | "report";
}

/**
 * The match in which each metric went worst, by metric key: where to look for
 * the moments behind a number. Only matches with enough tries count, and
 * "worst" needs a better one next to it (a single match is its own answer).
 * Equal ones: the latest. `matches` oldest first.
 */
export function worstMatches(matches: RateInput[]): Map<string, WorstMatch> {
  const all = new Map<string, WorstMatch[]>();
  matches.forEach((m, match) => {
    const shooting = new Set(playerMetrics(m.mech, m.aim).map((x) => x.key));
    for (const metric of playerMetrics(m.mech, m.aim, m.tactics, m.utility)) {
      if (!METRIC_DIRECTION[metric.key] || metric.unit === "" || !enough(metric)) continue;
      const row: WorstMatch = { match, metric, screen: shooting.has(metric.key) ? "mechanics" : "report" };
      all.set(metric.key, [...(all.get(metric.key) ?? []), row]);
    }
  });
  const out = new Map<string, WorstMatch>();
  for (const [key, rows] of all) {
    const bad = (r: WorstMatch) => r.metric.value! * (METRIC_DIRECTION[key] === "lower" ? 1 : -1);
    const worst = Math.max(...rows.map(bad));
    if (matches.length > 1 && rows.every((r) => bad(r) === worst)) continue;
    out.set(key, rows.filter((r) => bad(r) === worst).at(-1)!);
  }
  return out;
}

/** Average of the latest matches minus the ones before; null when there are too few to say. `values` oldest first. */
export function form(values: number[], recent = 3): number | null {
  if (values.length < recent * 2) return null;
  const avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  return avg(values.slice(-recent)) - avg(values.slice(0, -recent));
}
