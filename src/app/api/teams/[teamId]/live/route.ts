import { NextResponse, type NextRequest } from "next/server";
import { sessionUserId } from "@/lib/auth-request";
import { prisma } from "@/lib/db/prisma";
import { liveAnswer, liveNotFound } from "@/lib/live/http";
import { liveStripRows } from "@/lib/live/strip";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** GET /api/teams/[teamId]/live?match=: the team's sessions going on now, for its members (LiveStripRow[]). */
export async function GET(req: NextRequest, { params }: Props) {
  const { teamId } = await params;
  const userId = await sessionUserId(req);
  const member = userId && (await prisma.teamMember.findFirst({ where: { teamId, userId }, select: { id: true } }));
  if (!member) return liveNotFound();
  const matchId = req.nextUrl.searchParams.get("match") ?? undefined;
  return liveAnswer(async () => NextResponse.json({ sessions: await liveStripRows(prisma, teamId, matchId) }));
}
