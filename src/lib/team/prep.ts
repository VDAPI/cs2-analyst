/**
 * "Przed meczem": the rival on one map in the time before a match. Three
 * moments that open every half and decide it (pistol, the round after it,
 * full buys), on both sides: what they do (the site they go for, the setup
 * they stand in), in how many of the rounds seen and how many of those they
 * won, one round that shows it best and the grenades that come with it. What
 * holds for the whole team is in `habits.ts`.
 *
 * Built for few demos: every statement carries "n of N", nothing is claimed
 * from a single round, and a moment without rounds says so.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { AntiStratReport, BuyKind, RoundBreakdown } from "./antistrat";
import { EXECUTE_UTILITY_S, SETUP_PROBE_S } from "./antistrat";
import { shortPlace, sideOfPlace } from "./map-lanes";
import { ctSpotAt, nadeSpots, playOf, setupZones, type NadeSpot } from "./plays";

export type PrepMoment = "pistol" | "afterLoss" | "afterWin" | "full";
export const PREP_MOMENTS: PrepMoment[] = ["pistol", "afterLoss", "afterWin", "full"];

/** Rounds of a moment needed before it says anything. */
export const MIN_PREP_ROUNDS = 2;
/** Rounds from which a share reads as a percentage; below it, "2 of 3". */
export const PERCENT_FROM = 8;

/** One thing they do in a moment: `n` rounds, `won` of them. */
export type PrepLine = { n: number; won: number } & (
  | { kind: "site"; site: "A" | "B"; /** Ways in used in most of the rounds, busiest first. */ lanes: string[]; /** Median seconds of the entry. */ hitS: number | null }
  | { kind: "setup"; spots: Array<{ spot: string; n: number }> }
);

/** Every grenade of a type at one callout, thrown from wherever: what a player calls "the Banana smoke". */
export interface PrepNade {
  type: string;
  place: string;
  /** Rounds it was thrown in, and how many a round. */
  n: number;
  of: number;
  times: number;
  /** Median seconds of the first one. */
  s: number;
  by: string;
  /** The exact spots that came back, for the map and the tactic board. */
  marks: NadeSpot[];
}

export interface PrepCell {
  moment: PrepMoment;
  side: "T" | "CT";
  /** Rounds of this moment and side. */
  of: number;
  /** Rounds won of `of`. */
  wins: number;
  /** What they do most and the next thing, both seen at least twice (or the only round there is). */
  lines: PrepLine[];
  /** CT: a spot held by the same number in nearly every round, whatever the rest does. */
  steady: { spot: string; players: number; n: number; of: number } | null;
  /** What they buy (after a pistol). */
  buys: Array<{ buy: BuyKind; n: number }>;
  /** The most typical round: its routes / positions are what the small map draws. */
  sample: RoundBreakdown | null;
  /** Grenades in at least half of the rounds behind the statement (and ≥ 2); of a single round, that round's own. Smokes first. */
  nades: PrepNade[];
  /** Rounds to watch, the typical one first. */
  rounds: RoundBreakdown[];
}

export function momentOf(r: RoundBreakdown, prev: RoundBreakdown | undefined): PrepMoment | null {
  if (r.buy === "pistol") return "pistol";
  if (prev?.buy === "pistol") return prev.won ? "afterWin" : "afterLoss";
  return r.buy === "full" ? "full" : null;
}

/** The moment of every round; rounds of two demos never follow each other. */
export function moments(rounds: RoundBreakdown[]): Map<RoundBreakdown, PrepMoment | null> {
  const byRound = new Map(rounds.map((r) => [`${r.matchId}|${r.round}`, r]));
  return new Map(rounds.map((r) => [r, momentOf(r, byRound.get(`${r.matchId}|${r.round - 1}`))]));
}

const wonOf = (rounds: RoundBreakdown[]) => rounds.filter((r) => r.won).length;

export function biggest<K, V>(m: Map<K, V[]>): [K, V[]] | null {
  let best: [K, V[]] | null = null;
  for (const e of m) if (!best || e[1].length > best[1].length) best = e;
  return best;
}

export function groupBy<T, K>(xs: T[], key: (x: T) => K | null): Map<K, T[]> {
  const g = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (k == null) continue;
    const list = g.get(k);
    if (list) list.push(x);
    else g.set(k, [x]);
  }
  return g;
}

/** How far apart two rounds' positions are: each player to the nearest free one of the other round. */
function setupDistance(a: RoundBreakdown, b: RoundBreakdown): number {
  const free = b.positions.filter((p) => p.x != null && p.y != null).map((p) => ({ x: p.x!, y: p.y! }));
  let sum = 0;
  for (const p of a.positions) {
    if (p.x == null || p.y == null) continue;
    let best = -1;
    let bestD = 3000;
    free.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x!, q.y - p.y!);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    });
    sum += bestD;
    if (best >= 0) free.splice(best, 1);
  }
  return sum;
}

/** The round closest to all the others (its real positions, not an average nobody stood on). */
export function typicalSetup(rounds: RoundBreakdown[]): RoundBreakdown | null {
  let best: RoundBreakdown | null = null;
  let bestD = Infinity;
  for (const r of rounds) {
    const d = rounds.reduce((s, o) => s + (o === r ? 0 : setupDistance(r, o)), 0);
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

export const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const first = <T>(x: T | null, xs: T[]): T[] => (x == null ? xs : [x, ...xs.filter((y) => y !== x)]);

/** A place with its point: Vents on Nuke is A at the top and B at the bottom. */
type Standing = Parameters<typeof ctSpotAt>[1];

/** What a team calls the place a defender stands at. */
export const spotName = (map: string, p: Standing) => ctSpotAt(map, p) ?? shortPlace(map, p.place);

/** A CT smoke by the position it closes ("Ramp", not "Trophy"), as some of its landings tell; else by its callout. */
export function coverName(map: string, places: Standing[]): string {
  const spot = biggest(groupBy(places, (p) => ctSpotAt(map, p)))?.[0];
  return spot && spot !== "A" && spot !== "B" ? spot : shortPlace(map, biggest(groupBy(places, (p) => p.place))?.[0] ?? "");
}

/** Ways in taken in at least half of `rounds`, the most walked first, two at most. */
export function laneNames(map: string, rounds: RoundBreakdown[]): string[] {
  const seen = new Map<string, { rounds: number; players: number }>();
  for (const r of rounds)
    for (const { lane, ids } of playOf(map, r).lanes) {
      const e = seen.get(lane) ?? { rounds: 0, players: 0 };
      seen.set(lane, { rounds: e.rounds + 1, players: e.players + ids.length });
    }
  return [...seen]
    .filter(([, e]) => e.rounds * 2 >= rounds.length)
    .sort((a, b) => b[1].players - a[1].players)
    .slice(0, 2)
    .map(([lane]) => lane);
}

/** At most two lines, and nothing that happened once unless one round is all there is. */
const linesOf = <K>(groups: Map<K, RoundBreakdown[]>, of: number) =>
  [...groups]
    .filter(([, rs]) => rs.length >= Math.min(MIN_PREP_ROUNDS, of))
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 2);

type Statement = Pick<PrepCell, "lines" | "steady" | "sample" | "nades" | "rounds">;

function tCell(map: string, rounds: RoundBreakdown[]): Statement {
  const groups = linesOf(groupBy(rounds, (r) => r.aim), rounds.length);
  const shown = groups[0]?.[1] ?? rounds;
  const site = groups[0]?.[0] ?? null;
  const sample = [...shown].sort((a, b) => Number(b.site != null && b.site === b.aim) - Number(a.site != null && a.site === a.aim) || b.playersOnSite - a.playersOnSite)[0] ?? null;
  // Only what goes with the hit: a smoke on the other site is a fake or a default.
  const nades = nadeSpots(map, shown, (g, r) => (r.hitS == null || (g.s >= r.hitS - EXECUTE_UTILITY_S && g.s <= r.hitS + 3)) && (shown.length === 1 || !site || (sideOfPlace(map, g.place) ?? site) === site));
  return {
    lines: groups.map(([to, rs]) => {
      const hits = rs.flatMap((r) => (r.site === to && r.hitS != null ? [r.hitS] : []));
      return { kind: "site", site: to, lanes: laneNames(map, rs), n: rs.length, won: wonOf(rs), hitS: hits.length > 0 ? median(hits) : null };
    }),
    steady: null,
    sample,
    nades: repeated(nades, shown.length),
    rounds: first(sample, shown),
  };
}

/** From this many rounds, one spot held the same way in this share of them is a fact of its own. */
const STEADY_OF = 6;
const STEADY_SHARE = 0.75;

function ctCell(map: string, rounds: RoundBreakdown[]): Statement {
  const seen = rounds.filter((r) => r.positions.length > 0);
  const spots = new Map(seen.map((r) => [r, setupZones(map, r).map((z) => ({ spot: z.zone, n: z.ids.length }))]));
  // One round in five is not "how they stand": then they change it every round.
  const groups = linesOf(groupBy(seen, (r) => spots.get(r)!.map((s) => `${s.spot}:${s.n}`).join("|")), seen.length).filter(([, rs]) => rs.length * 4 >= seen.length);
  const shown = groups[0]?.[1] ?? seen;
  const sample = typicalSetup(shown);
  const held = [...groupBy([...spots.values()].flat(), (s) => `${s.n}|${s.spot}`).values()]
    .filter((same) => seen.length >= STEADY_OF && same.length >= seen.length * STEADY_SHARE && same.length > shown.length && !/^[AB]$/.test(same[0].spot))
    .sort((a, b) => b.length - a.length)[0];
  // What they throw at the start doesn't depend on who stands where: every round counts.
  const nades = nadeSpots(map, seen, (g) => g.s <= SETUP_PROBE_S + 5).map((n) => (n.type === "SMOKE" ? { ...n, place: coverName(map, n.hits.map((h) => h.g)) } : n));
  return {
    lines: groups.map(([, rs]) => ({ kind: "setup", spots: spots.get(rs[0])!, n: rs.length, won: wonOf(rs) })),
    steady: held ? { spot: held[0].spot, players: held[0].n, n: held.length, of: seen.length } : null,
    sample,
    nades: repeated(nades, seen.length),
    rounds: first(sample, shown),
  };
}

/** What closes or clears a position says more about a round than a flash. */
const NADE_ORDER = ["SMOKE", "MOLOTOV", "HE", "FLASH"];
const NADES_SHOWN = 4;

/** Grenades that come back; a single round shows its own. A smoke is never the one left out. */
function repeated(spots: NadeSpot[], of: number): PrepNade[] {
  const rank = (n: PrepNade) => NADE_ORDER.indexOf(n.type);
  return [...groupBy(spots, (n) => `${n.type}|${n.place}`).values()]
    .map((same): PrepNade => {
      const hits = same.flatMap((n) => n.hits);
      const byRound = [...groupBy(hits, (h) => h.r).values()];
      return {
        type: same[0].type,
        place: same[0].place,
        n: byRound.length,
        of,
        times: Math.max(1, median(byRound.map((h) => h.length))),
        s: median(byRound.map((h) => Math.min(...h.map((x) => x.g.s)))),
        by: biggest(groupBy(hits, (h) => h.g.by))![0],
        marks: same.filter((n) => of === 1 || n.n >= 2),
      };
    })
    .filter((n) => of === 1 || (n.n >= 2 && n.n * 2 >= of))
    .sort((a, b) => rank(a) - rank(b) || b.n - a.n || a.s - b.s)
    .filter((n, i) => i < NADES_SHOWN || n.type === "SMOKE")
    .slice(0, NADES_SHOWN + 1);
}

export function buildPrep(report: AntiStratReport, map: string): PrepCell[] {
  const date = new Map(report.matches.map((m, i) => [m.matchId, i]));
  // Newest demo first: ties go to what they did last.
  const rounds = [...report.rounds].sort((a, b) => (date.get(a.matchId) ?? 0) - (date.get(b.matchId) ?? 0) || a.round - b.round);
  const moment = moments(rounds);
  const cells: PrepCell[] = [];
  for (const m of PREP_MOMENTS) {
    for (const side of ["T", "CT"] as const) {
      const mine = rounds.filter((r) => r.side === side && moment.get(r) === m);
      const buys = [...groupBy(mine, (r) => r.buy)].map(([buy, rs]) => ({ buy, n: rs.length })).sort((a, b) => b.n - a.n);
      const seen: Statement = mine.length === 0 ? { lines: [], steady: null, sample: null, nades: [], rounds: [] } : side === "T" ? tCell(map, mine) : ctCell(map, mine);
      cells.push({ moment: m, side, of: mine.length, wins: wonOf(mine), buys: m === "afterLoss" || m === "afterWin" ? buys : [], ...seen });
    }
  }
  return cells;
}

/** Rounds worth ten minutes before the match: the typical one of every cell, then the best one of every habit. */
export function typicalRounds(cells: PrepCell[], habits: Array<{ rounds: RoundBreakdown[] }>): RoundBreakdown[] {
  const shown = cells.flatMap((c) => (c.sample && (c.side === "CT" || c.sample.site) ? [c.sample] : []));
  return [...new Set([...shown, ...habits.flatMap((h) => h.rounds.slice(0, 1))])];
}

/** World units of a route worth drawing before the hit: from the last corner, not from spawn. */
const APPROACH_U = 2200;

/** Routes of a T round cut to their last stretch: a default wanders all over the map before anyone goes in. */
export function approach(r: Pick<RoundBreakdown, "paths">): Pick<RoundBreakdown, "paths"> {
  return {
    paths: r.paths.map((p) => {
      let left = APPROACH_U;
      let from = p.points.length - 1;
      while (from > 0 && left > 0) {
        left -= Math.hypot(p.points[from][0] - p.points[from - 1][0], p.points[from][1] - p.points[from - 1][1]);
        from--;
      }
      return { ...p, points: p.points.slice(Math.max(0, from)) };
    }),
  };
}
