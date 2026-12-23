/**
 * The matches and throws one viewer may see on /lineups: their own library and
 * their team's matches, never anybody else's. Player names come only from there.
 */
import type { PrismaClient } from "@prisma/client";
import { canTrain } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { resolvePlayer } from "@/lib/progress/identity";
import { findTeamMatches, uniqueDemos, type TeamContext } from "@/lib/team/load";
import { teamSideInMatch, type FinalSide } from "@/lib/team/roster";
import { lineupOf } from "./persist";
import type { SeenThrow, Way } from "./view";

/** Newest matches of a map the screen reads. */
const MATCH_LIMIT = 60;

export interface SeenMatch {
  id: string;
  date: Date;
  scoreCT: number;
  scoreT: number;
  /** The side "we" finished on (roster, else the viewer's player); null = nobody of ours recognised. */
  ourSide: FinalSide | null;
  /** The team's match: what "can throw it" is counted on. */
  team: boolean;
  /** Final side per SteamID. */
  sideOf: Map<string, FinalSide>;
}

export async function loadSeenMatches(prisma: PrismaClient, userId: string, map: string, team: TeamContext | null): Promise<{ matches: SeenMatch[]; names: Map<string, string> }> {
  const [user, own, teamMatches] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true, faceitNickname: true } }),
    prisma.match.findMany({ where: { map, upload: { userId, deletedAt: null, pro: false, status: "COMPLETED" } }, orderBy: { date: "desc" }, take: MATCH_LIMIT, select: { id: true } }),
    team ? findTeamMatches(prisma, team, 400) : Promise.resolve([]),
  ]);
  const teamIds = new Set(teamMatches.filter((m) => m.map === map).map((m) => m.id));
  const rows = await prisma.match.findMany({
    where: { id: { in: [...new Set([...own.map((m) => m.id), ...teamIds])] } },
    orderBy: { date: "desc" },
    select: { id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true, players: { select: { steamId: true, name: true, team: true } } },
  });
  const seen = uniqueDemos([...rows].sort((a, b) => Number(teamIds.has(b.id)) - Number(teamIds.has(a.id)) || b.date.getTime() - a.date.getTime()))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, MATCH_LIMIT);
  const ownIds = new Set(own.map((m) => m.id));
  const mine = seen.filter((m) => ownIds.has(m.id));
  const me = resolvePlayer({
    sessionSteamId: user?.steamId,
    faceitNickname: user?.faceitNickname,
    appearances: mine.flatMap((m) => m.players.map((p) => ({ steamId: p.steamId, name: p.name, date: m.date.toISOString() }))),
    totalMatches: mine.length,
  }).steamId;
  const names = new Map<string, string>();
  for (const m of seen) for (const p of m.players) if (!names.has(p.steamId)) names.set(p.steamId, p.name);
  return {
    names,
    matches: seen.map((m) => ({
      id: m.id,
      date: m.date,
      scoreCT: m.scoreCT,
      scoreT: m.scoreT,
      ourSide: (team && teamSideInMatch(m.players, team.roster)) ?? m.players.find((p) => p.steamId === me)?.team ?? null,
      team: teamIds.has(m.id),
      sideOf: new Map(m.players.map((p) => [p.steamId, p.team])),
    })),
  };
}

/** Every stored throw of those matches, and the ways they were thrown. */
export async function loadSeenThrows(prisma: PrismaClient, matchIds: string[], placeOf: (p: Point3) => string | null): Promise<{ throws: SeenThrow[]; ways: Map<string, Way> }> {
  const rows = await prisma.lineupGroupThrow.findMany({
    where: { matchId: { in: matchIds } },
    select: { groupId: true, matchId: true, steamId: true, side: true, roundNumber: true, throwTick: true, clock: true, verdict: true, x: true, y: true, z: true, landX: true, landY: true, landZ: true },
  });
  const throws = rows.map((r) => ({
    groupId: r.groupId,
    matchId: r.matchId,
    steamId: r.steamId,
    side: r.side as "CT" | "T",
    round: r.roundNumber,
    tick: r.throwTick,
    clock: r.clock,
    verdict: (r.verdict ?? "none") as ThrowVerdict,
    x: r.x,
    y: r.y,
    z: r.z,
    land: { x: r.landX, y: r.landY, z: r.landZ },
  }));
  return { throws, ways: await loadWays(prisma, [...new Set(rows.map((r) => r.groupId))], placeOf) };
}

export async function loadWays(prisma: PrismaClient, ids: string[], placeOf: (p: Point3) => string | null, map?: string): Promise<Map<string, Way>> {
  const groups = ids.length > 0 ? await prisma.lineupGroup.findMany({ where: { id: { in: ids }, ...(map && { map }) } }) : [];
  return new Map(groups.map((g) => [g.id, lineupOf(g, placeOf)]));
}

/** Lineups by id, in that order, for a practice config: only those one spot is enough for. */
export async function loadTrainable(prisma: PrismaClient, map: string, ids: string[], placeOf: (p: Point3) => string | null): Promise<Way[]> {
  const ways = await loadWays(prisma, ids, placeOf, map);
  return ids.flatMap((id) => {
    const way = ways.get(id);
    return way && canTrain(way) ? [way] : [];
  });
}
