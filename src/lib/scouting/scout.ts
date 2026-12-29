/**
 * Fetch everything a scouting card needs for one FACEIT match room: the room,
 * then profile, lifetime stats and recent matches of all 10 players, each
 * through the response cache, plus what the viewer's own demos already say
 * about them. No demos are downloaded.
 */
import type { PrismaClient } from "@prisma/client";
import {
  FaceitApiError,
  getMatchRoom,
  getPlayer,
  getPlayerRecentGames,
  getPlayerStats,
} from "@/lib/faceit/api";
import type { FaceitRoomRosterPlayer } from "@/lib/faceit/types";
import { listUserTeams } from "@/lib/team/load";
import { findSameRival } from "@/lib/team/rival-demos";
import { canManageRivals } from "@/lib/team/roster";
import { loadDemoScouts } from "./demos";
import { cached, CACHE_TTL } from "./cache";
import { buildTeam, factionOf, mapIsOpen, roomMaps, summarizePlayer, type DemoScout, type ScoutReport } from "./analysis";

/** Players fetched at once, 3 Data API calls each: 10 players finish in 3 rounds. */
const PLAYERS_AT_ONCE = 4;

async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** 404 means "no such data" (e.g. a player who never played CS2 on FACEIT), not an outage. */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof FaceitApiError && err.status === 404) return null;
    throw err;
  }
}

/** The room is asked again every 20 s during the veto, and the demos of its players don't change meanwhile. */
const DEMOS_TTL_MS = 3 * 60_000;
const recentDemos = new Map<string, { at: number; demos: DemoScout[] }>();

async function demosOf(key: string, veto: boolean, load: () => Promise<DemoScout[]>): Promise<DemoScout[]> {
  const now = Date.now();
  for (const [k, v] of recentDemos) if (now - v.at > DEMOS_TTL_MS) recentDemos.delete(k);
  const kept = veto ? recentDemos.get(key) : undefined;
  if (kept) return kept.demos;
  const demos = await load();
  if (veto) recentDemos.set(key, { at: now, demos });
  return demos;
}

export class RoomNotFoundError extends Error {}

export async function scoutRoom(
  prisma: PrismaClient,
  matchId: string,
  viewer: { userId: string; faceitId: string | null; steamId: string | null }
): Promise<ScoutReport> {
  const room = await cached(
    prisma,
    `room:${matchId}`,
    (r) => (r && mapIsOpen(r) ? CACHE_TTL.roomInVeto : CACHE_TTL.room),
    () => orNull(getMatchRoom(matchId))
  );
  if (!room || !room.teams?.faction1 || !room.teams.faction2) throw new RoomNotFoundError(matchId);

  const { pool: mapPool, picked } = roomMaps(room);

  const rosters = (["faction1", "faction2"] as const).map((f) => room.teams?.[f]?.roster ?? []);
  const everyone: FaceitRoomRosterPlayer[] = rosters.flat();

  let lastError: unknown = null;
  const summaries = await pool(everyone, PLAYERS_AT_ONCE, async (p) => {
    const id = p.player_id;
    let lost = false;
    // One player FACEIT won't answer about must not cost the whole lobby.
    const orLost = async <T>(call: Promise<T | null>): Promise<T | null> => {
      try {
        return await call;
      } catch (err) {
        console.warn(`[scouting] player ${id} failed:`, err instanceof Error ? err.message : err);
        lastError = err;
        lost = true;
        return null;
      }
    };
    const [profile, stats, games] = await Promise.all([
      orLost(cached(prisma, `player:${id}`, CACHE_TTL.player, () => orNull(getPlayer(id)))),
      orLost(cached(prisma, `player-stats:${id}`, CACHE_TTL.playerStats, () => orNull(getPlayerStats(id)))),
      orLost(cached(prisma, `player-games:${id}`, CACHE_TTL.recentGames, () => orNull(getPlayerRecentGames(id)))),
    ]);
    return { ...summarizePlayer(p, profile, stats, games), failed: lost };
  });
  if (summaries.length > 0 && summaries.every((p) => p.failed)) throw lastError;
  const [first, second] = [summaries.slice(0, rosters[0].length), summaries.slice(rosters[0].length)];

  const [demos, teams, rivals] = await Promise.all([
    demosOf(`${viewer.userId}:${matchId}`, mapIsOpen(room), () =>
      loadDemoScouts(prisma, viewer.userId, summaries.map((p) => p.steamId).filter((s): s is string => s !== null), picked)
    ),
    listUserTeams(prisma, viewer.userId),
    prisma.teamRival.findMany({
      where: { team: { members: { some: { userId: viewer.userId } } } },
      select: { id: true, teamId: true, steamIds: true },
    }),
  ]);
  const savedRivals = ([["faction1", first], ["faction2", second]] as const).flatMap(([faction, players]) => {
    const ids = players.map((p) => p.steamId).filter((s): s is string => s !== null);
    const saved = ids.length > 0 ? findSameRival(ids, rivals) : null;
    return saved ? [{ faction, teamId: saved.teamId, id: saved.id }] : [];
  });

  const teamName = (f: "faction1" | "faction2", fallback: string) => room.teams?.[f]?.name || fallback;
  return {
    matchId: room.match_id ?? matchId,
    status: room.status,
    faceitUrl: room.faceit_url?.replace("{lang}", "pl") ?? null,
    mapPool,
    pickedMap: picked,
    teams: [
      buildTeam("faction1", teamName("faction1", "Team 1"), room.teams.faction1.avatar || null, first, mapPool),
      buildTeam("faction2", teamName("faction2", "Team 2"), room.teams.faction2.avatar || null, second, mapPool),
    ],
    myFaction: factionOf(room, viewer),
    fetchedAt: new Date().toISOString(),
    demos,
    rivalTeams: teams.filter((m) => canManageRivals(m.role)).map((m) => ({ id: m.team.id, name: m.team.name })),
    savedRivals,
  };
}
