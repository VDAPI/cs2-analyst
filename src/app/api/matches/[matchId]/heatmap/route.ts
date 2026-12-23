import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { loadHeatEvents } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";

interface Props {
  params: Promise<{ matchId: string }>;
}

/**
 * GET /api/matches/[matchId]/heatmap
 *
 * Every kill of one match (killer and victim with heights and position names),
 * for the uploader and, in a team or rival match, their teammates.
 */
export async function GET(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const where = await ownMatchWhere((await params).matchId, { allowTeam: true });
  const match = where && (await prisma.match.findFirst({ where, select: { id: true, map: true } }));
  if (!match) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ matches: [match.id], events: await loadHeatEvents(prisma, session.user.id, match.map, [match.id]) });
}
