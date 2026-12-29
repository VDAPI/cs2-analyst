/** The team's sessions going on now, as the strip on the team's and the match's page shows them. */
import type { PrismaClient } from "@prisma/client";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { teamSessions } from "./session";

export interface LiveStripRow {
  matchId: string;
  map: string;
  leader: string;
}

/** Oldest first. The caller has checked that the viewer is in the team. */
export async function liveStripRows(prisma: PrismaClient, teamId: string, matchId?: string): Promise<LiveStripRow[]> {
  const sessions = (await teamSessions(teamId)).filter((s) => !matchId || s.matchId === matchId).sort((a, b) => a.startedAt - b.startedAt);
  // The usual answer, without the database.
  if (sessions.length === 0) return [];
  const matches = await prisma.match.findMany({ where: { id: { in: sessions.map((s) => s.matchId) } }, select: { id: true, map: true } });
  return sessions.flatMap(({ matchId: id, leader }) => {
    const match = matches.find((m) => m.id === id);
    return match ? [{ matchId: id, map: mapDisplayName(match.map), leader: leader.name }] : [];
  });
}
