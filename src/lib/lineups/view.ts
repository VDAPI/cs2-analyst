/**
 * What /lineups shows, from the stored throws the viewer may see: what repeats
 * in one match (or in all of them), what one player throws at the same spot a
 * different way every time, and who can throw it. Pure, `npm run test:lineups`.
 */
import { canTrain, LAND_TOL } from "@/lib/analysis/lineups";
import type { GrenadeKind, Point3, ThrowTechnique } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";

/** So many throws of one way make it repeated, and make a player who "can throw it". */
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

export interface PlayerCount {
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
}

/** One player's throws at one spot from one place, never twice the same way. */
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
}

export interface MatchLineups {
  /** Thrown the same way at least KNOWS_FROM times. */
  repeated: WayInMatches[];
  mixed: MixedThrows[];
  /** Twice the same way: half way to a lineup. */
  pairs: WayInMatches[];
}

const inOrder = (a: SeenThrow, b: SeenThrow) => a.matchId.localeCompare(b.matchId) || a.tick - b.tick;

export function countPlayers(throws: readonly SeenThrow[]): PlayerCount[] {
  const n = new Map<string, number>();
  for (const t of throws) n.set(t.steamId, (n.get(t.steamId) ?? 0) + 1);
  return [...n].map(([steamId, c]) => ({ steamId, n: c })).sort((a, b) => b.n - a.n || a.steamId.localeCompare(b.steamId));
}

/** "2 of 3 worked"; null when nothing in the group can be judged (smokes). */
export function effectOf(throws: ReadonlyArray<Pick<SeenThrow, "verdict">>): { worked: number; judged: number } | null {
  const judged = throws.filter((t) => t.verdict !== "none");
  return judged.length > 0 ? { worked: judged.filter((t) => t.verdict === "worked").length, judged: judged.length } : null;
}

/** Worth putting into the team's set: repeatable from one spot, and at least half of the judged throws worked. */
export function worthKeeping(w: Pick<WayInMatches, "technique" | "speed" | "throws">): boolean {
  const e = effectOf(w.throws);
  return canTrain(w) && (!e || e.worked * 2 >= e.judged);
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

/**
 * @param throws every throw the viewer may see, of the chosen side's players
 * @param chosen the matches on screen
 */
export function matchLineups(
  throws: readonly SeenThrow[],
  ways: ReadonlyMap<string, Way>,
  chosen: ReadonlySet<string>,
  placeOf: (p: Point3) => string | null
): MatchLineups {
  const all = new Map<string, SeenThrow[]>();
  for (const t of throws) if (ways.has(t.groupId)) (all.get(t.groupId) ?? all.set(t.groupId, []).get(t.groupId)!).push(t);
  const inMatches: WayInMatches[] = [];
  for (const [id, list] of all) {
    const here = list.filter((t) => chosen.has(t.matchId)).sort(inOrder);
    if (here.length < 2) continue;
    inMatches.push({
      ...ways.get(id)!,
      throws: here,
      total: { throws: list.length, matches: new Set(list.map((t) => t.matchId)).size },
      players: countPlayers(list),
    });
  }
  const order = (a: WayInMatches, b: WayInMatches) =>
    Number(worthKeeping(b)) - Number(worthKeeping(a)) || b.throws.length - a.throws.length || b.total.throws - a.total.throws || a.key.localeCompare(b.key);
  const repeated = inMatches.filter((w) => w.throws.length >= KNOWS_FROM).sort(order);
  const taken = new Set(repeated.map((w) => w.key));

  // The same player, grenade, place and target, but no two throws alike enough.
  const spots: Array<{ steamId: string; type: GrenadeKind; from: string; land: Point3; throws: SeenThrow[] }> = [];
  for (const t of throws.filter((t) => chosen.has(t.matchId) && ways.has(t.groupId) && !taken.has(t.groupId)).sort(inOrder)) {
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
    .filter((s) => s.throws.length >= KNOWS_FROM)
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
      };
    })
    .sort((a, b) => b.throws.length - a.throws.length || a.key.localeCompare(b.key));

  const inMixed = new Set(mixed.flatMap((m) => m.throws));
  const pairs = inMatches.filter((w) => w.throws.length === 2 && !w.throws.every((t) => inMixed.has(t))).sort(order);
  return { repeated, mixed, pairs };
}

export interface SetEntry extends WayInMatches {
  /** Roster players with at least KNOWS_FROM throws of it. */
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
      known: players.filter((p) => p.n >= KNOWS_FROM).length,
    };
  });
}
