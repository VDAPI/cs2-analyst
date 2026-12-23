/**
 * Moves the demos of a player's own team-analysis folders (/team-analysis,
 * private) into the team: the teams found in a folder become rivals in a
 * group with the folder's name. Nothing is deleted and the folders keep
 * their demos; a demo only gets its rival, so running it again finds nothing
 * left to do.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { folderChain, userFolders, type FolderRow } from "./folders";
import { withTeamLock, type TeamContext } from "./load";
import { findSameRival, lineupName, teamsInDemos, type DemoHead, type RosterOption } from "./rival-demos";
import { MAX_RIVALS, TEAM_NAME_MAX, rivalSideInMatch } from "./roster";

const oldDemoWhere = (userId: string): Prisma.DemoUploadWhereInput => ({
  userId,
  kind: "TEAM",
  deletedAt: null,
  status: "COMPLETED",
  rivalId: null,
  folder: { teamId: null },
});

/** Demos in the player's own folders that no rival has yet. */
export const countOldDemos = (prisma: PrismaClient, userId: string) => prisma.demoUpload.count({ where: oldDemoWhere(userId) });

export interface FolderPlan {
  /** Group the rivals go to; null = none. */
  group: string | null;
  rivals: Array<{ name: string; steamIds: string[]; matchIds: string[] }>;
}

/**
 * The next team the demos leave no doubt about: one we already scout, or one
 * seen more often than whoever it played (two teams of one series are not).
 */
function clearTeam(demos: DemoHead[], ourRoster: string[], known: Array<{ steamIds: string[] }>): RosterOption | null {
  const teams = teamsInDemos(demos, ourRoster);
  const scouted = teams.find((t) => findSameRival(t.steamIds, known));
  if (scouted) return scouted;
  const together = (a: RosterOption, b: RosterOption) =>
    demos.some((m) => rivalSideInMatch(m.players, a.steamIds) && rivalSideInMatch(m.players, b.steamIds));
  return teams.find((t) => !teams.some((o) => o !== t && o.demos >= t.demos && together(t, o))) ?? null;
}

/**
 * What one folder turns into. A folder with a saved roster (its own or a
 * parent's) is a rival with that name; otherwise every team its demos leave no
 * doubt about is one. Demos that don't tell
 * stay together as a rival without players: the queue asks who it is.
 */
export function planFolder(
  rows: FolderRow[],
  folderId: string,
  demos: DemoHead[],
  ourRoster: string[],
  known: Array<{ steamIds: string[] }>
): FolderPlan {
  const chain = folderChain(rows, folderId);
  const owner = chain.findLastIndex((f) => f.steamIds.length > 0);
  const folder = chain[chain.length - 1];
  const plan: FolderPlan = { group: owner >= 0 ? (chain[owner - 1]?.name ?? null) : folder.name, rivals: [] };
  let rest = demos;
  const take = (name: string, steamIds: string[]) => {
    const mine = rest.filter((m) => rivalSideInMatch(m.players, steamIds));
    if (mine.length === 0) return;
    plan.rivals.push({ name, steamIds, matchIds: mine.map((m) => m.id) });
    rest = rest.filter((m) => !mine.includes(m));
  };
  if (owner >= 0) take(chain[owner].name.slice(0, TEAM_NAME_MAX), chain[owner].steamIds);
  for (let team = clearTeam(rest, ourRoster, known); team; team = clearTeam(rest, ourRoster, known)) take(lineupName(team.names), team.steamIds);
  if (rest.length > 0) plan.rivals.push({ name: folder.name.slice(0, TEAM_NAME_MAX), steamIds: [], matchIds: rest.map((m) => m.id) });
  return plan;
}

export async function importOldFolders(prisma: PrismaClient, ctx: TeamContext, userId: string): Promise<{ demos: number; full: boolean }> {
  const teamId = ctx.team.id;
  return withTeamLock(prisma, teamId, async (tx) => {
    const folders = await userFolders(prisma, userId);
    const uploads = await tx.demoUpload.findMany({
      where: oldDemoWhere(userId),
      select: {
        folderId: true,
        match: {
          select: { id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true, players: { select: { steamId: true, name: true, team: true } } },
        },
      },
    });
    const rivals = await tx.teamRival.findMany({ where: { teamId }, select: { id: true, steamIds: true, folderId: true } });
    const groups = new Map((await tx.teamFolder.findMany({ where: { teamId }, select: { id: true, name: true } })).map((g) => [g.name, g.id]));
    let demos = 0;
    let full = false;
    for (const folderId of new Set(uploads.flatMap((u) => u.folderId ?? []))) {
      const heads = uploads.flatMap((u) => (u.folderId === folderId && u.match ? [u.match] : []));
      const plan = planFolder(folders, folderId, heads, ctx.roster, rivals);
      for (const r of plan.rivals) {
        let rival = findSameRival(r.steamIds, rivals);
        if (!rival && rivals.length >= MAX_RIVALS) {
          full = true;
          continue;
        }
        let groupId = plan.group ? groups.get(plan.group) : undefined;
        if (plan.group && !groupId && !rival?.folderId) {
          groupId = (await tx.teamFolder.create({ data: { teamId, userId, name: plan.group }, select: { id: true } })).id;
          groups.set(plan.group, groupId);
        }
        if (!rival) {
          rival = await tx.teamRival.create({
            data: { teamId, name: r.name, steamIds: r.steamIds, folderId: groupId, createdById: userId },
            select: { id: true, steamIds: true, folderId: true },
          });
          rivals.push(rival);
        } else if (groupId && !rival.folderId) {
          await tx.teamRival.update({ where: { id: rival.id }, data: { folderId: groupId } });
          rival.folderId = groupId;
        }
        demos += (await tx.demoUpload.updateMany({ where: { userId, matchId: { in: r.matchIds }, rivalId: null }, data: { rivalId: rival.id } })).count;
      }
    }
    return { demos, full };
  });
}
