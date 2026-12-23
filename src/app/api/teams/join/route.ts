import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { guessMemberSteamId, withTeamLock } from "@/lib/team/load";
import { MAX_MEMBERS, MAX_TEAMS_PER_USER, isInviteCode, isSteamId64 } from "@/lib/team/roster";

const schema = z.object({
  code: z.string().refine(isInviteCode),
  /** "That's me": a player the team lists without an account. */
  steamId: z.string().refine(isSteamId64).optional(),
});

/**
 * POST /api/teams/join — join a team with its invite code (as a player).
 * `known` in the answer: whether the team can already find the new member in demos.
 */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("teamJoin", userId);
  if (limited) return limited;

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid code" }, { status: 400 });

  const team = await prisma.team.findUnique({
    where: { inviteCode: body.data.code },
    select: { id: true, members: { select: { userId: true } } },
  });
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (team.members.some((m) => m.userId === userId)) return NextResponse.json({ id: team.id, known: true });
  if (team.members.length >= MAX_MEMBERS) return NextResponse.json({ error: "Team full", max: MAX_MEMBERS }, { status: 409 });
  const count = await prisma.teamMember.count({ where: { userId } });
  if (count >= MAX_TEAMS_PER_USER) return NextResponse.json({ error: "Team limit", max: MAX_TEAMS_PER_USER }, { status: 409 });

  const [guess, account] = await Promise.all([
    guessMemberSteamId(prisma, userId),
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } }),
  ]);
  // Re-count under the team lock: parallel joins could all see the last free seat.
  const joined = await withTeamLock(prisma, team.id, async (tx) => {
    const now = await tx.team.findUnique({ where: { id: team.id }, select: { extraSteamIds: true, members: { select: { userId: true } } } });
    if (now?.members.some((m) => m.userId === userId)) return { known: true };
    if (!now || now.members.length >= MAX_MEMBERS) return null;
    const { extraSteamIds } = now;
    // Only a player the team itself lists can be claimed.
    const picked = body.data.steamId && extraSteamIds.includes(body.data.steamId) ? body.data.steamId : null;
    const steamId = picked ?? guess;
    await tx.teamMember.create({ data: { teamId: team.id, userId, role: "PLAYER", steamId } });
    // They have an account now: left on the list, they would stay "ours" after leaving the team.
    const inDemos = steamId ?? account?.steamId;
    if (inDemos && extraSteamIds.includes(inDemos)) {
      await tx.team.update({ where: { id: team.id }, data: { extraSteamIds: extraSteamIds.filter((id) => id !== inDemos) } });
    }
    return { known: inDemos != null };
  });
  if (!joined) return NextResponse.json({ error: "Team full", max: MAX_MEMBERS }, { status: 409 });
  return NextResponse.json({ id: team.id, known: joined.known });
}
