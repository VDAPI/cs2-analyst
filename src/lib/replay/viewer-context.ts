/**
 * Who is watching a match's replay: their team for this match, their role in
 * it and whose mistakes are "ours". Server only.
 */
import type { PrismaClient } from "@prisma/client";
import { rosterSteamIds, teamSideInMatch } from "@/lib/team/roster";
import type { ReplayViewer } from "./types";

/**
 * Null when the match has no live analysis. Doesn't check access: callers do
 * (`ownMatchWhere(id, { allowTeam: true })` or `getMatchAccess`).
 */
export async function getReplayViewer(prisma: PrismaClient, userId: string, matchId: string): Promise<ReplayViewer | null> {
  const [upload, user, memberships] = await Promise.all([
    prisma.demoUpload.findFirst({
      where: { matchId, deletedAt: null },
      select: { userId: true, pro: true, match: { select: { players: { select: { steamId: true, team: true } } } } },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } }),
    prisma.teamMember.findMany({
      where: { userId },
      orderBy: { joinedAt: "desc" },
      select: {
        role: true,
        steamId: true,
        team: {
          select: {
            id: true,
            name: true,
            extraSteamIds: true,
            members: { select: { userId: true, steamId: true, user: { select: { steamId: true } } } },
          },
        },
      },
    }),
  ]);
  if (!upload?.match) return null;
  const players = upload.match.players;
  const inMatch = (id: string | null | undefined): id is string => !!id && players.some((p) => p.steamId === id);
  const sideOf = (side: "CT" | "T") => players.filter((p) => p.team === side).map((p) => p.steamId);
  const isUploader = upload.userId === userId;

  // Our match = the roster played it together and a member uploaded it.
  for (const m of upload.pro ? [] : memberships) {
    if (!m.team.members.some((x) => x.userId === upload.userId)) continue;
    const roster = rosterSteamIds(
      m.team.members.map((x) => ({ steamId: x.steamId, accountSteamId: x.user.steamId })),
      m.team.extraSteamIds
    );
    const side = teamSideInMatch(players, roster);
    if (!side) continue;
    const mine = [m.steamId, user?.steamId].find(inMatch) ?? null;
    return {
      userId,
      steamId: mine,
      team: { id: m.team.id, name: m.team.name, role: m.role },
      ownSteamIds: sideOf(side),
      isUploader,
    };
  }

  const mine = [user?.steamId, ...memberships.map((m) => m.steamId)].find(inMatch) ?? null;
  const mySide = players.find((p) => p.steamId === mine)?.team;
  return { userId, steamId: mine, team: null, ownSteamIds: mySide ? sideOf(mySide) : [], isUploader };
}
