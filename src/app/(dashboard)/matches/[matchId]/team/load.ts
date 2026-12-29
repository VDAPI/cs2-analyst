import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import type { TFunction } from "@/lib/i18n/translate";
import { folderOptions, userFolders } from "@/lib/team/folders";
import { getMatchTeamReport } from "@/lib/team/map-report";
import { positionsTeamId } from "@/lib/team/map-lanes-load";
import { rivalSideInMatch, rosterSteamIds, teamSideInMatch, type FinalSide } from "@/lib/team/roster";

const SIDES: FinalSide[] = ["CT", "T"];

/**
 * Everything the team view of a match shares between the screen and the print
 * page: access, whose the two lineups are, which one is analysed and its
 * report. Null when the viewer may not see the match.
 */
export async function loadTeamMatch(matchId: string, asked: string | undefined, t: TFunction) {
  const where = await ownMatchWhere(matchId, { allowAdmin: true, allowTeam: true });
  if (!where) return null;
  const [match, session] = await Promise.all([
    prisma.match.findFirst({
      where,
      select: {
        id: true,
        map: true,
        date: true,
        tickRate: true,
        scoreCT: true,
        scoreT: true,
        players: { orderBy: { hltvRating: "desc" }, select: { steamId: true, name: true, team: true } },
      },
    }),
    getServerSession(authOptions),
  ]);
  const userId = session?.user?.id;
  if (!match || !userId) return null;

  const [memberships, folders, upload, teamId] = await Promise.all([
    prisma.teamMember.findMany({
      where: { userId },
      orderBy: { joinedAt: "asc" },
      select: {
        team: {
          select: {
            id: true,
            name: true,
            extraSteamIds: true,
            members: { select: { steamId: true, user: { select: { steamId: true } } } },
            rivals: { select: { name: true, steamIds: true } },
          },
        },
      },
    }),
    userFolders(prisma, userId),
    prisma.demoUpload.findFirst({ where: { matchId, userId, deletedAt: null }, select: { id: true, kind: true, folderId: true } }),
    positionsTeamId(prisma, userId),
  ]);
  const teams = memberships.map((m) => m.team);

  // Our team in this match, else the lineup the viewer played in.
  const ours = teams.flatMap((team) => {
    const roster = rosterSteamIds(team.members.map((m) => ({ steamId: m.steamId, accountSteamId: m.user.steamId })), team.extraSteamIds);
    const side = teamSideInMatch(match.players, roster);
    return side ? [{ id: team.id, side, name: team.name }] : [];
  });
  const [own] = ours;
  const ourSide = own?.side ?? match.players.find((p) => p.steamId === session.user.steamId)?.team ?? null;

  const rivals = teams.flatMap((team) => team.rivals);
  const named = (list: Array<{ name: string; steamIds: string[] }>, side: FinalSide) => list.find((k) => rivalSideInMatch(match.players, k.steamIds) === side)?.name;
  const rivalSide = SIDES.find((s) => s !== ourSide && named(rivals, s)) ?? null;
  const nameOf = (side: FinalSide) =>
    (own?.side === side ? own.name : (named(rivals, side) ?? named(folders, side))) ??
    t("teamMatch.lineup", { name: match.players.find((p) => p.team === side)?.name ?? side });

  // Us first; in a demo we did not play, the rival it was added for.
  const main = ourSide ?? rivalSide ?? "CT";
  const lineups = [...SIDES].sort((a, b) => Number(b === main) - Number(a === main)).map((side) => ({ side, name: nameOf(side) }));
  const side = SIDES.find((s) => s === asked) ?? main;
  const report = await getMatchTeamReport(prisma, matchId, side, teamId);
  return {
    match,
    lineups,
    side,
    /** Whether advice is for the analysed team, against it, or nobody's. */
    whose: side === ourSide ? ("ours" as const) : ourSide != null || side === rivalSide ? ("rival" as const) : ("other" as const),
    score: (side === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT]) as [number, number],
    report: report && report.rounds.length > 0 ? report : null,
    /** `played`: the analysed lineup is this team's, so a tactic can start from the round itself. */
    teams: teams.map(({ id, name }) => ({ id, name, played: ours.some((o) => o.id === id && o.side === side) })),
    filing: upload && { uploadId: upload.id, kind: upload.kind, folderId: upload.folderId, folders: folderOptions(folders).map(({ id, path }) => ({ id, path })) },
  };
}
