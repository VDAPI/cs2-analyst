/**
 * Costly situations: the unit the report counts. One lost duel often holds
 * several mistakes (ran, shot while moving, nobody could trade), and listing
 * each of them made a normal match look like 50 failures. Mistakes of one
 * player at most SITUATION_GAP_S apart in a round are one situation; it is
 * costly when any of them cost something.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import type { FindingView } from "./view";
import { CAUSES, causeOf, causeWeight, type Cause } from "./causes";

export const SITUATION_GAP_S = 5;
/** A death this long after the last mistake still belongs to the situation. */
const DEATH_AFTER_S = 3;
const DEATH_BEFORE_S = 0.5;
/** Dying this soon after starting a reload: the reload is what killed you. */
export const RELOAD_DEATH_S = 2.5;
export const TOP_INSIGHTS = 3;
/** Decisions of a whole round: no moment to watch, so they stay on the economy screen and the full list. */
const NOT_A_MOMENT = new Set(["bad_force", "no_drop", "predictable_position"]);

type SituationFinding = Pick<FindingView, "id" | "type" | "steamId" | "roundNumber" | "tick" | "roundTime" | "costly">;

export interface SituationKill {
  roundNumber: number;
  tick: number;
  victimSteamId: string;
  attackerSteamId: string;
  attackerName: string;
  weapon: string;
  headshot: boolean;
  throughSmoke?: boolean;
  wallbang?: boolean;
  victimPosX?: number;
  victimPosY?: number;
  victimPosZ?: number;
  attackerPosX?: number;
  attackerPosY?: number;
  attackerPosZ?: number;
}

export interface SituationDeath {
  tick: number;
  attackerSteamId: string;
  attackerName: string;
  weapon: string;
  headshot: boolean;
}

export interface Situation<F extends SituationFinding = FindingView> {
  /** Stable while the findings are ("R4-31337"): round and first tick. */
  key: string;
  round: number;
  /** Ticks of the first mistake and of the end (last mistake or the death). */
  from: number;
  to: number;
  /** The moment it is known by: the death, else the last costly mistake. */
  tick: number;
  /** Seconds the round had been live at `tick`. */
  roundTime: number;
  /** When the bomb went down, on the same scale; null when it didn't. For `fmtRoundTime`. */
  plantTime: number | null;
  /** In time order. */
  findings: F[];
  costly: boolean;
  death: SituationDeath | null;
  /** Every cause in it, once each, in time order. */
  causes: Cause[];
  /** What the report files it under. */
  main: Cause;
}

export interface Insight<F extends SituationFinding = FindingView> {
  cause: Cause;
  /** Costly situations with this cause, in time order. */
  situations: Situation<F>[];
  deaths: number;
}

export interface SituationReport<F extends SituationFinding = FindingView> {
  /** Every situation of the player, in time order. */
  all: Situation<F>[];
  costly: Situation<F>[];
  /** Top causes over the costly situations; a situation can count for several. */
  insights: Insight<F>[];
  /** Costly situations none of the insights covers. */
  rest: Situation<F>[];
}

/** What the situations need to know about the match (`loadSituationMatch`). */
export interface SituationMatch {
  tickRate: number;
  kills: SituationKill[];
  /** Tick of the plant per round. */
  plants: Map<number, number>;
  /** Tick at which each round was decided. */
  ends?: Map<number, number>;
  /** Side in a round of a team that finished on `finalSide`. */
  sideAt?: (finalSide: "CT" | "T", round: number) => "CT" | "T";
}

/** One player's situations of a match. `findings` may hold other players' rows; they are ignored. */
export function buildSituations<F extends SituationFinding>(
  findings: F[],
  match: SituationMatch,
  steamId: string
): SituationReport<F> {
  const { tickRate, kills } = match;
  const mine = findings
    .filter((f) => f.steamId === steamId && causeOf(f.type) != null && !NOT_A_MOMENT.has(f.type))
    .sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick);
  const groups: F[][] = [];
  for (const f of mine) {
    const last = groups[groups.length - 1];
    const prev = last?.[last.length - 1];
    if (prev && prev.roundNumber === f.roundNumber && f.tick - prev.tick <= SITUATION_GAP_S * tickRate) last.push(f);
    else groups.push([f]);
  }

  const deaths = kills.filter((k) => k.victimSteamId === steamId);
  const all = groups.map((g): Situation<F> => {
    const first = g[0];
    const last = g[g.length - 1];
    const kill =
      deaths.find(
        (k) =>
          k.roundNumber === first.roundNumber &&
          k.tick >= first.tick - DEATH_BEFORE_S * tickRate &&
          k.tick <= last.tick + DEATH_AFTER_S * tickRate
      ) ?? null;
    const known = [...g].reverse().find((f) => f.costly) ?? last;
    const tick = kill?.tick ?? known.tick;
    const plant = match.plants.get(first.roundNumber);
    const causes = [...new Set(g.map((f) => causeOf(f.type) as Cause))];
    return {
      key: `R${first.roundNumber}-${first.tick}`,
      round: first.roundNumber,
      from: first.tick,
      to: Math.max(last.tick, tick),
      tick,
      roundTime: Math.max(0, known.roundTime + (tick - known.tick) / tickRate),
      plantTime: plant == null ? null : known.roundTime + (plant - known.tick) / tickRate,
      findings: g,
      costly: g.some((f) => f.costly),
      death: kill
        ? {
            tick: kill.tick,
            attackerSteamId: kill.attackerSteamId,
            attackerName: kill.attackerName,
            weapon: kill.weapon,
            headshot: kill.headshot,
          }
        : null,
      causes,
      main: causes[0],
    };
  });

  const costly = all.filter((s) => s.costly);
  // Score = situations × weight: one habit repeated five times beats a
  // heavier one-off.
  const ranked = CAUSES.map((cause) => ({ cause, situations: costly.filter((s) => s.causes.includes(cause)) }))
    .filter((i) => i.situations.length > 0)
    .map((i) => ({ ...i, score: i.situations.length * causeWeight(i.cause) }))
    .sort((a, b) => b.score - a.score || CAUSES.indexOf(a.cause) - CAUSES.indexOf(b.cause));
  const order = ranked.map((r) => r.cause);

  for (const s of all) {
    const reload = s.findings.find((f) => causeOf(f.type) === "reload");
    s.main =
      reload && s.death && s.death.tick - reload.tick <= RELOAD_DEATH_S * tickRate
        ? "reload"
        : order.find((c) => s.causes.includes(c)) ?? s.causes[0];
  }

  const insights = ranked.slice(0, TOP_INSIGHTS).map(({ cause, situations }) => ({
    cause,
    situations,
    deaths: situations.filter((s) => s.death).length,
  }));
  const covered = new Set(insights.flatMap((i) => i.situations.map((s) => s.key)));
  return { all, costly, insights, rest: costly.filter((s) => !covered.has(s.key)) };
}

/** Longest clip of a situation, seconds; a longer one keeps its end. */
export const SITUATION_CLIP_S = 12;
const CLIP_LEAD_S = 2;
const CLIP_TAIL_S = 1.5;

/** Ticks of a situation's 2D clip: shortly before the first mistake until just after the death (or the last mistake). */
export function situationClip(s: Pick<Situation<SituationFinding>, "from" | "to">, tickRate: number): { from: number; to: number } {
  const to = Math.round(s.to + CLIP_TAIL_S * tickRate);
  return { from: Math.max(0, Math.round(s.from - CLIP_LEAD_S * tickRate), to - SITUATION_CLIP_S * tickRate), to };
}

/**
 * The situation each insight card opens on: the plainest example of its cause
 * (filed under it, fewest other mistakes, a death), and not one another card
 * already shows, when there is a choice.
 */
export function shownSituations<F extends SituationFinding>(insights: Insight<F>[]): string[] {
  const used = new Set<string>();
  return insights.map(({ cause, situations }) => {
    const best = [...situations].sort(
      (a, b) =>
        Number(used.has(a.key)) - Number(used.has(b.key)) ||
        Number(b.main === cause) - Number(a.main === cause) ||
        a.causes.length - b.causes.length ||
        Number(b.death != null) - Number(a.death != null)
    )[0];
    used.add(best.key);
    return best.key;
  });
}

/** Costly situations per player, for the player picker. */
export function costlyCounts<F extends SituationFinding>(
  findings: F[],
  match: SituationMatch,
  steamIds: string[]
): Map<string, number> {
  return new Map(steamIds.map((id) => [id, buildSituations(findings, match, id).costly.length]));
}

/** Opens the report on this situation's clip window. */
export const situationHref = (matchId: string, steamId: string, key: string): string =>
  `/report/${matchId}?player=${steamId}&s=${encodeURIComponent(key)}`;
