import { prisma } from "@/lib/db/prisma";
import { MAX_PROGRESS_MATCHES } from "./load";
import type { MatchInput } from "./metrics";

/**
 * The player's matches (at most MAX_PROGRESS_MATCHES, oldest → newest) with
 * only what the badge and map rules read: the scoreboard, first shots,
 * stopping and serious mistakes. Everything else is null, so never judge a
 * metric on them; `loadProgress` reads the full rows.
 */
export async function loadMatchLog(userId: string, steamId: string): Promise<MatchInput[]> {
  const rows = await prisma.match.findMany({
    where: { upload: { kind: "PLAYER", userId, deletedAt: null }, players: { some: { steamId } } },
    orderBy: { date: "desc" },
    take: MAX_PROGRESS_MATCHES,
    select: {
      id: true, date: true, map: true, scoreCT: true, scoreT: true, findingsVersion: true,
      players: {
        where: { steamId },
        select: { name: true, team: true, kills: true, deaths: true, adr: true, hltvRating: true, hsPercent: true, firstKills: true, clutchWins: true },
      },
      mechanics: { where: { steamId }, select: { firstShots: true, firstShotsMoving: true, counterStrafes: true, counterStrafeAvgMs: true } },
    },
  });
  const ids = rows.map((r) => r.id);
  const [rounds, serious] = await Promise.all([
    prisma.round.groupBy({ by: ["matchId"], where: { matchId: { in: ids } }, _count: { _all: true } }),
    prisma.finding.groupBy({ by: ["matchId"], where: { matchId: { in: ids }, steamId, severity: "high" }, _count: { _all: true } }),
  ]);
  const roundsOf = new Map(rounds.map((r) => [r.matchId, r._count._all]));
  const highOf = new Map(serious.map((r) => [r.matchId, r._count._all]));
  return rows.reverse().map((r) => ({
    matchId: r.id,
    date: r.date.toISOString(),
    map: r.map,
    scoreCT: r.scoreCT,
    scoreT: r.scoreT,
    rounds: roundsOf.get(r.id) ?? 0,
    player: { ...r.players[0], team: r.players[0].team === "T" ? "T" : "CT" },
    mech: r.mechanics[0] ? { ...r.mechanics[0], firstShotHits: 0, hits: 0, headHits: 0 } : null,
    aim: null,
    tactics: null,
    utility: null,
    findings: r.findingsVersion ? { high: highOf.get(r.id) ?? 0, medium: 0, low: 0 } : null,
  }));
}
