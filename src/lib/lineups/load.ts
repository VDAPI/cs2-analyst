/**
 * The matches and throws one viewer may see on /lineups: their own library and
 * their team's matches, never anybody else's. Player names come only from there.
 */
import type { PrismaClient } from "@prisma/client";
import { canTrain } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { findTeamMatches, uniqueDemos, type TeamContext } from "@/lib/team/load";
import type { FinalSide } from "@/lib/team/roster";
import { lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { LINEUPS_STAMP, lineupOf } from "./persist";
import type { SeenThrow, Way } from "./view";

/** Newest matches of a map the screen offers. */
const MATCH_LIMIT = 60;

export interface SeenMatch {
  id: string;
  date: Date;
  scoreCT: number;
  scoreT: number;
  /** The side "we" finished on (src/lib/team/viewer-side.ts); null = nobody of ours played. */
  ourSide: FinalSide | null;
  /** "nick +4" per final side. */
  lineupNames: Record<FinalSide, string>;
  /** The team's match: what "can throw it" is counted on. */
  team: boolean;
  /** Final side per SteamID. */
  sideOf: Map<string, FinalSide>;
  /** Its throws are in lineup groups by today's rules. */
  ready: boolean;
}

export async function loadSeenMatches(prisma: PrismaClient, userId: string, map: string, team: TeamContext | null): Promise<{ matches: SeenMatch[]; names: Map<string, string> }> {
  const [own, teamMatches, sideOfUs] = await Promise.all([
    prisma.match.findMany({ where: { map, upload: { userId, deletedAt: null, pro: false, status: "COMPLETED" } }, orderBy: { date: "desc" }, take: MATCH_LIMIT, select: { id: true } }),
    team ? findTeamMatches(prisma, team, 400) : Promise.resolve([]),
    loadViewerSide(prisma, userId),
  ]);
  const teamIds = new Set(teamMatches.filter((m) => m.map === map).map((m) => m.id));
  const rows = await prisma.match.findMany({
    where: { id: { in: [...new Set([...own.map((m) => m.id), ...teamIds])] } },
    orderBy: { date: "desc" },
    select: { id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true, lineupsVersion: true, players: { select: { steamId: true, name: true, team: true, kills: true } } },
  });
  const seen = uniqueDemos([...rows].sort((a, b) => Number(teamIds.has(b.id)) - Number(teamIds.has(a.id)) || b.date.getTime() - a.date.getTime()))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, MATCH_LIMIT);
  const names = new Map<string, string>();
  for (const m of seen) for (const p of m.players) if (!names.has(p.steamId)) names.set(p.steamId, p.name);
  return {
    names,
    matches: seen.map((m) => ({
      id: m.id,
      date: m.date,
      scoreCT: m.scoreCT,
      scoreT: m.scoreT,
      ourSide: sideOfUs(m.players),
      lineupNames: { CT: lineupName(m.players.filter((p) => p.team === "CT")), T: lineupName(m.players.filter((p) => p.team === "T")) },
      team: teamIds.has(m.id),
      sideOf: new Map(m.players.map((p) => [p.steamId, p.team])),
      ready: m.lineupsVersion === LINEUPS_STAMP,
    })),
  };
}

/** Stored throws of the matches, all of them or only of the given lineups. */
export async function loadSeenThrows(prisma: PrismaClient, matchIds: string[], groupIds?: string[]): Promise<SeenThrow[]> {
  if (matchIds.length === 0 || groupIds?.length === 0) return [];
  const rows = await prisma.lineupGroupThrow.findMany({
    where: { matchId: { in: matchIds }, ...(groupIds && { groupId: { in: groupIds } }) },
    select: { groupId: true, matchId: true, steamId: true, side: true, roundNumber: true, throwTick: true, clock: true, verdict: true, x: true, y: true, z: true, landX: true, landY: true, landZ: true },
  });
  return rows.map((r) => ({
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
}

/**
 * The kept throws of the chosen matches, and those of the ways that repeat
 * there in the viewer's other matches: for "9x in 4 matches" and who can do it.
 */
export async function loadChosenThrows(prisma: PrismaClient, chosen: string[], others: string[], keep: (t: SeenThrow) => boolean): Promise<SeenThrow[]> {
  const here = (await loadSeenThrows(prisma, chosen)).filter(keep);
  const times = new Map<string, number>();
  for (const t of here) times.set(t.groupId, (times.get(t.groupId) ?? 0) + 1);
  const repeated = [...times].flatMap(([id, n]) => (n > 1 ? [id] : []));
  return [...here, ...(await loadSeenThrows(prisma, others, repeated)).filter(keep)];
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
