/**
 * Who "we" are in a match, one answer for every map screen (grenades, heatmaps,
 * lineups): the viewer's team when enough of its roster played together, else
 * the side of the viewer's own player. Nobody of ours in the match = null, and
 * the screen names both lineups ("nick +4") instead of guessing.
 */
import type { PrismaClient } from "@prisma/client";
import { getTeamContext, guessMemberSteamId } from "./load";
import { teamSideInMatch, type FinalSide } from "./roster";

interface SidePlayer {
  steamId: string;
  team: FinalSide;
}

/** Pure rule: rosters first (oldest team first), then the viewer's player. */
export function viewerSide(players: SidePlayer[], rosters: string[][], steamId: string | null): FinalSide | null {
  for (const roster of rosters) {
    const side = teamSideInMatch(players, roster);
    if (side) return side;
  }
  return players.find((p) => p.steamId === steamId)?.team ?? null;
}

/** "nick +4": the lineup's best fragger and how many more. */
export function lineupName(players: Array<{ name: string; kills: number }>): string {
  const [first, ...rest] = [...players].sort((a, b) => b.kills - a.kills || a.name.localeCompare(b.name));
  return first ? (rest.length > 0 ? `${first.name} +${rest.length}` : first.name) : "?";
}

/** The lineup a screen opens on when nobody of ours played: the winners. */
export function defaultLineup(match: { scoreCT: number; scoreT: number }): FinalSide {
  return match.scoreT > match.scoreCT ? "T" : "CT";
}

/** The viewer's rosters and own player, once per request; then ask per match. */
export async function loadViewerSide(prisma: PrismaClient, userId: string): Promise<(players: SidePlayer[]) => FinalSide | null> {
  const [memberships, user] = await Promise.all([
    prisma.teamMember.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { teamId: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } }),
  ]);
  const [teams, steamId] = await Promise.all([
    Promise.all(memberships.map((m) => getTeamContext(prisma, userId, m.teamId))),
    user?.steamId ?? guessMemberSteamId(prisma, userId),
  ]);
  const rosters = teams.flatMap((ctx) => (ctx ? [ctx.roster] : []));
  return (players) => viewerSide(players, rosters, steamId);
}
