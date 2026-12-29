/**
 * Where the lobby's own lineup wins its duels on a map, from the demos the
 * viewer may read: the /heatmaps numbers narrowed down to the players who are
 * in this lobby (a random teammate from last week says nothing about today).
 */
import type { PrismaClient } from "@prisma/client";
import { regionBalance, zoneBalance, type Balance, type HeatEvent, type RegionBalance, type Side } from "@/lib/analysis/duel-zones";
import { loadHeatEvents, loadZoneShapes, mapScope, type ZoneShapes } from "@/lib/analysis/duel-zones-load";

/** Newest matches read: enough duels to judge a site, recent enough to still be true. */
const GROUND_MATCHES = 20;
/** Fewer duels than this on both sides together and there is no picture to show. */
export const GROUND_MIN_DUELS = 40;

/** One player with this share of the duels: the numbers are theirs, not the team's. */
const MAIN_SHARE = 0.7;

export interface GroundSide {
  balance: Balance;
  regions: RegionBalance[];
}

export interface Ground {
  map: string;
  matches: number;
  /** Nicknames (as in the demos) of the lobby's players the duels belong to. */
  players: string[];
  /** Whose result it is: only the one who fought MAIN_SHARE of the duels, else all of `players`. */
  by: string[];
  shapes: ZoneShapes;
  sides: Record<Side, GroundSide>;
}

/** `unlinked`: there are demos, but not who the viewer is in them, so more of them wouldn't help. */
export interface GroundAnswer {
  ground: Ground | null;
  unlinked?: boolean;
}

/** Only the duels in which one of `ids` won or died on the followed lineup's side. Pure. */
export function lineupDuels(events: readonly HeatEvent[], focus: ReadonlyMap<string, Side>, ids: ReadonlySet<string>): HeatEvent[] {
  return events.filter((e) => ids.has(ownPlayer(e, focus)));
}

/** The followed lineup's player in a duel. */
const ownPlayer = (e: HeatEvent, focus: ReadonlyMap<string, Side>) => (e.team === focus.get(e.match) ? e.victim.id : e.by.id);

/** Who fought MAIN_SHARE of the duels, null when they are shared. Pure. */
export function mainPlayer(events: readonly HeatEvent[], focus: ReadonlyMap<string, Side>): string | null {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(ownPlayer(e, focus), (counts.get(ownPlayer(e, focus)) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] / events.length >= MAIN_SHARE ? top[0] : null;
}

export async function loadGround(prisma: PrismaClient, userId: string, map: string, steamIds: string[]): Promise<GroundAnswer> {
  const scope = await mapScope(prisma, userId, map);
  if (scope && scope.focus.mode !== "ours") return { ground: null, unlinked: true };
  return { ground: scope && (await groundIn(prisma, userId, map, steamIds, scope)) };
}

async function groundIn(prisma: PrismaClient, userId: string, map: string, steamIds: string[], scope: NonNullable<Awaited<ReturnType<typeof mapScope>>>): Promise<Ground | null> {
  const ids = new Set(steamIds);
  const ours = scope.players.filter((p) => ids.has(p.id));
  const played = scope.matches
    .filter((m) => m.side !== null && ours.some((p) => p.team[m.id] === m.side))
    .slice(0, GROUND_MATCHES);
  if (played.length === 0) return null;

  const [all, shapes] = await Promise.all([loadHeatEvents(prisma, userId, map, played.map((m) => m.id)), loadZoneShapes(prisma, userId, map)]);
  const focus = new Map(played.map((m) => [m.id, m.side!]));
  const events = lineupDuels(all, focus, ids);
  const sideOf = (side: Side): GroundSide => {
    const balance = zoneBalance(events, { focus, side, player: null });
    return { balance, regions: shapes.regions ? regionBalance(balance, shapes.regions) : [] };
  };
  const sides = { CT: sideOf("CT"), T: sideOf("T") };
  const duels = (s: GroundSide) => s.balance.wins + s.balance.losses;
  if (duels(sides.CT) + duels(sides.T) < GROUND_MIN_DUELS) return null;
  const fought = ours.filter((p) => played.some((m) => p.team[m.id] === m.side));
  const main = mainPlayer(events, focus);
  return {
    map,
    matches: played.length,
    players: fought.map((p) => p.name),
    by: fought.filter((p) => main === null || p.id === main).map((p) => p.name),
    shapes,
    sides,
  };
}
