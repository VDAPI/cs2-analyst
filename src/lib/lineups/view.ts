/**
 * What /lineups shows, from the stored throws the viewer may see: what repeats
 * in one match (or in all of them), what one player throws at the same spot in
 * several different ways, and who can throw it. Pure, `npm run test:lineups`.
 */
import { canTrain, LAND_TOL } from "@/lib/analysis/lineups";
import type { GrenadeKind, Point3, ThrowTechnique } from "@/lib/analysis/utility";
import { isJudged, needsChange, type ThrowVerdict } from "@/lib/analysis/utility-verdict";

/** So many throws of one way make it repeated, and are the least for a player who "can throw it". */
export const KNOWS_FROM = 3;

/** One stored throw of a match the viewer may open. */
export interface SeenThrow {
  groupId: string;
  matchId: string;
  steamId: string;
  side: "CT" | "T";
  round: number;
  tick: number;
  clock: number | null;
  verdict: ThrowVerdict;
  x: number;
  y: number;
  z: number;
  land: Point3;
}

/** The way of throwing a group stands for. */
export interface Way {
  key: string;
  type: GrenadeKind;
  technique: ThrowTechnique;
  /** Where to stand and look. */
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  speed?: number | null;
  land: Point3;
  landPlace: string | null;
  throwPlace: string | null;
}

export interface Effect {
  worked: number;
  judged: number;
}

export interface PlayerCount extends Effect {
  steamId: string;
  n: number;
}

export interface WayInMatches extends Way {
  /** Throws in the chosen matches, in the order they were thrown. */
  throws: SeenThrow[];
  /** In every match the viewer may see, the chosen side's players only. */
  total: { throws: number; matches: number };
  /** Who throws it, over the same matches, most first. */
  players: PlayerCount[];
  /** Judged so many times in all those matches and never worked: worth changing. 0 = no such thing to say. */
  change: number;
}

/** One player's throws at one spot from one place, no two of them the same way. */
export interface MixedThrows {
  key: string;
  steamId: string;
  type: GrenadeKind;
  landPlace: string | null;
  throwPlace: string | null;
  start: Point3;
  land: Point3;
  techniques: Array<{ technique: ThrowTechnique; n: number }>;
  throws: SeenThrow[];
  /** As in WayInMatches. */
  change: number;
}

export interface MatchLineups {
  /** Thrown the same way at least KNOWS_FROM times. */
  repeated: WayInMatches[];
  mixed: MixedThrows[];
  /** Twice the same way: half way to a lineup. */
  pairs: WayInMatches[];
}

const inOrder = (a: SeenThrow, b: SeenThrow) => a.matchId.localeCompare(b.matchId) || a.tick - b.tick;

/** "2 of 3 worked"; null when nothing in the group can be judged (smokes). */
export function effectOf(throws: ReadonlyArray<Pick<SeenThrow, "verdict">>): Effect | null {
  const judged = throws.filter((t) => isJudged(t.verdict));
  return judged.length > 0 ? { worked: judged.filter((t) => t.verdict === "worked").length, judged: judged.length } : null;
}

export function countPlayers(throws: readonly SeenThrow[]): PlayerCount[] {
  const by = new Map<string, SeenThrow[]>();
  for (const t of throws) by.set(t.steamId, [...(by.get(t.steamId) ?? []), t]);
  return [...by].map(([steamId, list]) => ({ steamId, n: list.length, ...(effectOf(list) ?? { worked: 0, judged: 0 }) })).sort((a, b) => b.n - a.n || a.steamId.localeCompare(b.steamId));
}

/** At least half of the judged throws worked; nothing judged is not a yes. */
const worksWell = (e: Effect | null) => e !== null && e.judged > 0 && e.worked * 2 >= e.judged;

/** "Can throw it": the same throw often enough, of any grenade (a group lands on one spot). Whether it works is another number. */
export const knowsIt = (p: Pick<PlayerCount, "n">) => p.n >= KNOWS_FROM;

/** How many judged throws say the way needs a change (none of them worked); 0 = nothing to say. */
function changeOf(throws: readonly SeenThrow[]): number {
  return needsChange(throws.map((t) => t.verdict)) ? (effectOf(throws)?.judged ?? 0) : 0;
}

/** Worth putting into the team's set: repeatable from one spot, and at least half of the judged throws worked. */
export function worthKeeping(w: Pick<WayInMatches, "technique" | "speed" | "throws">): boolean {
  const e = effectOf(w.throws);
  return canTrain(w) && (!e || worksWell(e));
}

/** First and last round clock of the throws, when they were all timed. */
export function clockRange(throws: ReadonlyArray<Pick<SeenThrow, "clock">>): { from: number; to: number } | null {
  const c = throws.flatMap((t) => (t.clock == null ? [] : [t.clock]));
  return c.length > 0 ? { from: Math.max(...c), to: Math.min(...c) } : null;
}

const middle = (ps: readonly Point3[]): Point3 => ({
  x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
  y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
  z: ps.reduce((s, p) => s + p.z, 0) / ps.length,
});

/** @param list every throw of the way the viewer may see, the chosen side's players only */
export function wayInMatches(way: Way, list: readonly SeenThrow[], chosen: ReadonlySet<string>): WayInMatches {
  return {
    ...way,
    throws: list.filter((t) => chosen.has(t.matchId)).sort(inOrder),
    total: { throws: list.length, matches: new Set(list.map((t) => t.matchId)).size },
    players: countPlayers(list),
    change: changeOf(list),
  };
}

/** The row a lineup is in: its own, or the player's mix one of its throws is a part of; null = in none, thrown once. */
export function rowOfLineup(found: MatchLineups, id: string): string | null {
  const row = [...found.repeated, ...found.pairs].find((w) => w.key === id) ?? found.mixed.find((m) => m.throws.some((t) => t.groupId === id));
  return row?.key ?? null;
}

/**
 * @param throws the chosen side's throws in the chosen matches, and the same players' throws of those ways elsewhere
 * @param chosen the matches on screen
 */
export function matchLineups(
  throws: readonly SeenThrow[],
  ways: ReadonlyMap<string, Way>,
  chosen: ReadonlySet<string>,
  placeOf: (p: Point3) => string | null
): MatchLineups {
  // A decoy repeats, but nobody trains one.
  const isLineup = (t: SeenThrow) => (ways.get(t.groupId)?.type ?? "DECOY") !== "DECOY";
  const all = new Map<string, SeenThrow[]>();
  for (const t of throws) if (isLineup(t)) (all.get(t.groupId) ?? all.set(t.groupId, []).get(t.groupId)!).push(t);
  const inMatches: WayInMatches[] = [];
  for (const [id, list] of all) {
    const way = wayInMatches(ways.get(id)!, list, chosen);
    if (way.throws.length > 1) inMatches.push(way);
  }
  const order = (a: WayInMatches, b: WayInMatches) =>
    Number(worthKeeping(b)) - Number(worthKeeping(a)) || b.throws.length - a.throws.length || b.total.throws - a.total.throws || a.key.localeCompare(b.key);
  const repeated = inMatches.filter((w) => w.throws.length >= KNOWS_FROM).sort(order);
  const taken = new Set(repeated.map((w) => w.key));

  // The same player, grenade, place and target, but no two throws alike: what they threw twice the same way is a pair, not a mix.
  const own = new Map<string, number>();
  const ownKey = (t: SeenThrow) => `${t.steamId}|${t.groupId}`;
  for (const t of throws) if (chosen.has(t.matchId)) own.set(ownKey(t), (own.get(ownKey(t)) ?? 0) + 1);
  const spots: Array<{ steamId: string; type: GrenadeKind; from: string; land: Point3; throws: SeenThrow[] }> = [];
  for (const t of throws.filter((t) => chosen.has(t.matchId) && isLineup(t) && !taken.has(t.groupId) && own.get(ownKey(t)) === 1).sort(inOrder)) {
    const type = ways.get(t.groupId)!.type;
    const from = placeOf(t);
    if (!from) continue;
    const spot = spots.find((s) => s.steamId === t.steamId && s.type === type && s.from === from && Math.hypot(s.land.x - t.land.x, s.land.y - t.land.y) <= LAND_TOL && Math.abs(s.land.z - t.land.z) <= LAND_TOL);
    if (spot) {
      spot.throws.push(t);
      spot.land = middle(spot.throws.map((x) => x.land));
    } else spots.push({ steamId: t.steamId, type, from, land: t.land, throws: [t] });
  }
  const mixed = spots
    // Many ways that work need no advice.
    .filter((s) => s.throws.length >= KNOWS_FROM && !worksWell(effectOf(s.throws)))
    .map((s): MixedThrows => {
      const n = new Map<ThrowTechnique, number>();
      for (const t of s.throws) {
        const technique = ways.get(t.groupId)!.technique;
        n.set(technique, (n.get(technique) ?? 0) + 1);
      }
      return {
        key: `mixed:${s.steamId}:${s.throws[0].matchId}:${s.throws[0].tick}`,
        steamId: s.steamId,
        type: s.type,
        landPlace: placeOf(s.land),
        throwPlace: s.from,
        start: middle(s.throws),
        land: s.land,
        techniques: [...n].map(([technique, c]) => ({ technique, n: c })).sort((a, b) => b.n - a.n),
        throws: s.throws,
        change: changeOf(s.throws),
      };
    })
    .sort((a, b) => b.throws.length - a.throws.length || a.key.localeCompare(b.key));

  const inMixed = new Set(mixed.flatMap((m) => m.throws));
  const pairs = inMatches.filter((w) => w.throws.length === 2 && !w.throws.every((t) => inMixed.has(t))).sort(order);
  return { repeated, mixed, pairs };
}

/** A lineup by its name, "Smoke Outside". */
export interface NamedLineup {
  key: string;
  type: GrenadeKind;
  place: string | null;
}

/** Where a way was thrown for the second time: from then on it is a lineup with a number. */
export interface FirstRepeat extends NamedLineup {
  /** Which of the viewer's matches. */
  at: number;
  /** Throws of the way in that match. */
  here: number;
  tick: number;
}

export interface LineupNames {
  /** `n`: tells it from the others of its name ("Smoke Outside #2"); null when it is the only one. */
  of: ReadonlyMap<string, { place: string | null; n: number | null }>;
}

const nameKey = (l: Pick<NamedLineup, "type" | "place">) => `${l.type}|${l.place ?? ""}`;

/**
 * Numbers lineups of one name in the order they appeared, so a new match only
 * adds numbers; within a match the repeated ones come before the pairs.
 * `later` (in its order) follows.
 */
export function numberLineups(seen: readonly FirstRepeat[], later: readonly NamedLineup[]): LineupNames {
  const pair = (r: FirstRepeat) => Number(r.here < KNOWS_FROM);
  const order = [...seen].sort((a, b) => a.at - b.at || pair(a) - pair(b) || a.tick - b.tick || a.key.localeCompare(b.key));
  const count = new Map<string, number>();
  const all = new Map<string, NamedLineup & { n: number }>();
  for (const l of [...order, ...later]) {
    if (all.has(l.key)) continue;
    const n = (count.get(nameKey(l)) ?? 0) + 1;
    count.set(nameKey(l), n);
    all.set(l.key, { ...l, n });
  }
  return { of: new Map([...all].map(([key, l]) => [key, { place: l.place, n: count.get(nameKey(l)) === 1 ? null : l.n }])) };
}

export interface SetEntry extends WayInMatches {
  /** Roster players who can throw it (`knowsIt`). */
  known: number;
}

/** The team's set: how often each roster player threw each lineup in the team's matches. */
export function teamSet(ways: readonly Way[], throws: readonly SeenThrow[], roster: readonly string[]): SetEntry[] {
  const ours = new Set(roster);
  return ways.map((w) => {
    const list = throws.filter((t) => t.groupId === w.key && ours.has(t.steamId)).sort(inOrder);
    const players = countPlayers(list);
    return {
      ...w,
      throws: list,
      total: { throws: list.length, matches: new Set(list.map((t) => t.matchId)).size },
      players,
      change: changeOf(list),
      known: players.filter(knowsIt).length,
    };
  });
}
