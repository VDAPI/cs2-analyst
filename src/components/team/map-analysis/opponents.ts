import { prisma } from "@/lib/db/prisma";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { opponentNames } from "@/lib/team/map-view";

/** Names of the teams on the other side of a report's matches, as far as the team knows them. */
export async function loadOpponents(report: AntiStratReport, known: Array<{ name: string; steamIds: string[] }>): Promise<Map<string, string>> {
  if (known.length === 0) return new Map();
  const matchIds = report.matches.map((m) => m.matchId);
  const players = await prisma.matchPlayer.findMany({ where: { matchId: { in: matchIds } }, select: { matchId: true, steamId: true } });
  return opponentNames(
    matchIds.map((matchId) => ({ matchId, players: players.filter((p) => p.matchId === matchId).map((p) => p.steamId) })),
    known
  );
}
