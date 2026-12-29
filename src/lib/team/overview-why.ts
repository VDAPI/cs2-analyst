/**
 * Why the weak side of the overview loses its rounds: the reason most of them
 * share, by the same rules as the match screen (`lossReason`), where it
 * happens and who shoots from where. Read from the team's own map reports, so
 * it never disagrees with a match opened from here.
 *
 * Pure module, covered by scripts/team-tests/overview.ts.
 */
import { canTrain, type Lineup } from "@/lib/analysis/lineups";
import type { AntiStratReport, RoundBreakdown, RoundDuel } from "./antistrat";
import { reportLanes } from "./breakdown-text";
import { keyMoment, lossReason, untradedOpening, type LossReason } from "./loss-reason";
import { shortPlace } from "./map-lanes";
import { REPLAY_LEAD_S, tickAt } from "./match-view";
import type { Moment, SideLeak } from "./overview";

/** The lineup for "smoke him first": lands on the shooter, thrown by the attack from one spot, the most used one. `base` as the lineups screen lists it, `flat` = the land on the report's flat map. */
export function answerLineup<T extends Pick<Lineup, "type" | "side" | "technique" | "speed" | "land">>(base: T[], shooter: { x: number; y: number }, flat: (x: number, y: number, z: number) => readonly [number, number]): T | null {
  const near = base.flatMap((l) => {
    const off = l.type === "SMOKE" && l.side !== "CT" && canTrain(l) ? far(flat(l.land.x, l.land.y, l.land.z), [shooter.x, shooter.y]) : Infinity;
    return off <= SMOKED_U ? [l] : [];
  });
  return near[0] ?? null;
}

/** Reasons that are about how a team plays, not about its money. */
const PLAYED: ReadonlySet<LossReason> = new Set(["opening", "advantage", "time", "postPlant", "retake"]);
/** Rounds that have to share something before it is said. */
export const MIN_SHARED = 3;
/** Our smoke within this of the shooter takes his view, once it has spread. */
const SMOKED_U = 300;
const SPREAD_S = 1.5;
const SMOKE_S = 18;
/** Closer than this a smoke is no answer: he was not holding an angle. */
const LONG_ANGLE_U = 700;

export interface SharedPlace {
  place: string;
  n: number;
}

export interface LeakWhy {
  reason: LossReason;
  /** Rounds of the leak lost for it, of those lost at the same stage. */
  n: number;
  of: number;
  /** Where most of those deaths happen, on one map. */
  at: (SharedPlace & { map: string }) | null;
  /** Where most of the deaths at that place are shot from, on average; `awp` of them with an AWP. */
  from: (SharedPlace & { awp: number; x: number; y: number }) | null;
  /** Walked out before our own smoke was up on the shooter, in every one of those rounds. */
  answer: "smokeFirst" | null;
  /** The deaths to draw, the shared place first: killer and victim, world units. */
  duels: Array<{ from: [number, number]; to: [number, number]; shared: boolean }>;
  /** Newest match first. */
  moments: Moment[];
}

interface MapRounds {
  map: string;
  report: AntiStratReport;
}

const top = <T>(xs: T[], key: (x: T) => string): [string, T[]] | null => {
  const by = new Map<string, T[]>();
  for (const x of xs) by.set(key(x), [...(by.get(key(x)) ?? []), x]);
  return [...by].filter(([k]) => k !== "").sort((a, b) => b[1].length - a[1].length)[0] ?? null;
};
const far = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The stage most of the leak's rounds are lost at. */
export const leakStage = ({ lostAt }: Pick<SideLeak, "lostAt">): "before" | "after" => (lostAt.before >= lostAt.after ? "before" : "after");

/**
 * `sheets`: our own map reports. `matches`: the matches the overview counts,
 * newest first, with their tick rates; other matches of a report are left out.
 */
export function leakWhy(leak: Pick<SideLeak, "side" | "map" | "lostAt">, sheets: MapRounds[], matches: Array<{ matchId: string; tickRate: number }>): LeakWhy | null {
  const order = new Map(matches.map((m, i) => [m.matchId, i]));
  const stage = leakStage(leak);
  const lost = sheets
    .filter((s) => !leak.map || s.map === leak.map)
    .flatMap(({ map, report }) => {
      const byRound = new Map(report.rounds.map((r) => [`${r.matchId}|${r.round}`, r]));
      return report.rounds
        .filter((r) => r.side === leak.side && !r.won && order.has(r.matchId) && (r.plantS == null) === (stage === "before"))
        .map((r) => ({ r, map, lanes: reportLanes(report), reason: lossReason(r, (n) => byRound.get(`${r.matchId}|${n}`)) }));
    });
  const best = top(lost.filter((x) => x.reason && PLAYED.has(x.reason)), (x) => x.reason!);
  if (!best || best[1].length < MIN_SHARED) return null;
  const reason = best[0] as LossReason;
  const rounds = best[1].sort((a, b) => order.get(a.r.matchId)! - order.get(b.r.matchId)! || a.r.round - b.r.round);

  const deaths = rounds.flatMap(({ r, map, lanes }) => {
    const d = reason === "opening" ? untradedOpening(r) : keyMoment(r, reason).duel;
    return d?.ours ? [{ r, d, map, at: shortPlace(lanes, d.vPlace), from: d.kPlace ? shortPlace(lanes, d.kPlace) : "" }] : [];
  });
  const at = enough(top(deaths, (x) => `${x.map}|${x.at}`), 1);
  const from = at && enough(top(at, (x) => x.from), at.length / 2);
  // The same callout, or a man close by: he was not holding a line a smoke would cut.
  const smokeable = from?.every((x) => x.from !== x.at && x.d.k && far(x.d.k, x.d.v) >= LONG_ANGLE_U && !smoked(x.r, x.d));
  const shooters = from?.flatMap((x) => (x.d.k ? [x.d.k] : [])) ?? [];
  const mean = (i: 0 | 1) => Math.round(shooters.reduce((sum, k) => sum + k[i], 0) / Math.max(1, shooters.length));
  const rate = new Map(matches.map((m) => [m.matchId, m.tickRate]));

  return {
    reason,
    n: rounds.length,
    of: lost.length,
    at: at && { map: at[0].map, place: at[0].at, n: at.length },
    from: from && { place: from[0].from, n: from.length, awp: from.filter((x) => /awp/i.test(x.d.weapon)).length, x: mean(0), y: mean(1) },
    answer: smokeable && leak.side === "T" ? "smokeFirst" : null,
    duels: deaths
      .filter((x) => x.map === (at ?? deaths)[0].map)
      .flatMap((x) => (x.d.k ? [{ from: x.d.k, to: x.d.v, shared: at?.includes(x) ?? false }] : []))
      .sort((a, b) => Number(b.shared) - Number(a.shared)),
    moments: rounds.map(({ r }) => ({ matchId: r.matchId, round: r.round, tick: tickAt(r, Math.max(0, keyMoment(r, reason).s - REPLAY_LEAD_S), rate.get(r.matchId) ?? 64) })),
  };
}

/** Shared by enough rounds, and by more than `min` of them. */
const enough = <T>(group: [string, T[]] | null, min: number): T[] | null => (group && group[1].length >= MIN_SHARED && group[1].length > min ? group[1] : null);

/** Our smoke stood on the shooter when he fired. */
const smoked = (r: RoundBreakdown, d: RoundDuel) =>
  r.thrown.some((g) => g.type === "SMOKE" && d.s >= g.s + SPREAD_S && d.s <= g.s + SMOKE_S && g.x != null && g.y != null && d.k != null && (far([g.x, g.y], d.k) <= SMOKED_U || g.place === d.kPlace));
