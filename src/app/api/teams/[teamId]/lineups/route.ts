import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { readableLineups } from "@/lib/lineups/base";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext, withTeamLock } from "@/lib/team/load";
import { canManageContent } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string }>;
}

const schema = z.object({ groupId: z.string().uuid() }).strict();
/** More lineups than a team can practise. */
const MAX_TEAM_LINEUPS = 200;

/** POST /api/teams/[teamId]/lineups — put a lineup into the team's set (owner, coach). Adding it twice changes nothing. */
export async function POST(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageContent(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { groupId } = body.data;
  // Somebody else's private lineup answers like one that doesn't exist.
  const group = await prisma.lineupGroup.findUnique({ where: { id: groupId }, select: { map: true } });
  if (!group || !(await readableLineups(prisma, session.user.id, group.map, [groupId])).has(groupId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const added = await withTeamLock(prisma, teamId, async (tx) => {
    if ((await tx.teamLineup.count({ where: { teamId, groupId: { not: groupId } } })) >= MAX_TEAM_LINEUPS) return false;
    await tx.teamLineup.upsert({ where: { teamId_groupId: { teamId, groupId } }, create: { teamId, groupId }, update: {} });
    return true;
  });
  if (!added) return NextResponse.json({ error: "Set limit", max: MAX_TEAM_LINEUPS }, { status: 409 });
  return NextResponse.json({ groupId }, { status: 201 });
}
