/**
 * Leaving a team (S17), shared by "leave", the owner removing a member and
 * account deletion: the owner's role passes to the next member (a coach
 * first, then the longest member), and a team with nobody left is deleted
 * with its rivals and boards. Rival groups the leaver made (TeamFolder rows
 * of the team) pass to the owner, or deleting the account would take them.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { nextOwner } from "./roster";

type Tx = Prisma.TransactionClient | PrismaClient;

/**
 * Deletes a team with its rivals and boards. Moments its members saved on
 * demos stay with whoever wrote them, as private notes.
 */
export async function deleteTeam(tx: Tx, teamId: string): Promise<void> {
  await tx.mapNote.updateMany({ where: { teamId }, data: { teamId: null } });
  // Rival groups go with the team; left behind they would turn into private folders of whoever made them.
  await tx.teamFolder.deleteMany({ where: { teamId } });
  await tx.team.delete({ where: { id: teamId } });
}

export async function removeMember(tx: Tx, teamId: string, userId: string): Promise<"left" | "deleted"> {
  const members = await tx.teamMember.findMany({ where: { teamId }, select: { id: true, userId: true, role: true, joinedAt: true } });
  const leaving = members.find((m) => m.userId === userId);
  if (!leaving) return "left";
  const heir = leaving.role === "OWNER" ? nextOwner(members, userId) : null;
  if (members.length <= 1) {
    await deleteTeam(tx, teamId);
    return "deleted";
  }
  await tx.teamMember.delete({ where: { id: leaving.id } });
  if (heir && !members.some((m) => m.role === "OWNER" && m.userId !== userId)) {
    await tx.teamMember.update({ where: { id: heir.id }, data: { role: "OWNER" } });
  }
  const owner = heir ?? members.find((m) => m.role === "OWNER");
  if (owner) await tx.teamFolder.updateMany({ where: { teamId, userId }, data: { userId: owner.userId } });
  return "left";
}

/** Every team of a user, left one by one (account deletion). */
export async function leaveAllTeams(tx: Tx, userId: string): Promise<void> {
  const rows = await tx.teamMember.findMany({ where: { userId }, select: { teamId: true } });
  for (const r of rows) await removeMember(tx, r.teamId, userId);
}

/** A player listed "without an account" who now has one in the team leaves that list. */
export async function dropExtraPlayer(tx: Tx, teamId: string, steamId: string | null | undefined): Promise<void> {
  if (!steamId) return;
  const team = await tx.team.findUnique({ where: { id: teamId }, select: { extraSteamIds: true } });
  if (!team?.extraSteamIds.includes(steamId)) return;
  await tx.team.update({ where: { id: teamId }, data: { extraSteamIds: team.extraSteamIds.filter((id) => id !== steamId) } });
}
