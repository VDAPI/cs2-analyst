import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { getTeamContext } from "@/lib/team/load";
import { loadBoardSources, loadRivalSources, loadRoundPlays } from "@/lib/team/board-sources";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** GET /api/teams/[teamId]/boards/sources — rivals and played rounds a new tactic can start from; `?rival=<id>` that rival's matches; `?match=<id>` its rounds by play. */
export async function GET(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { searchParams } = new URL(req.url);
  const rivalId = searchParams.get("rival");
  const matchId = searchParams.get("match");
  if (matchId) {
    const { t } = await getT();
    const plays = await loadRoundPlays(prisma, t, ctx, matchId, rivalId);
    return plays ? NextResponse.json({ plays }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!rivalId) return NextResponse.json(await loadBoardSources(prisma, ctx));
  const matches = await loadRivalSources(prisma, ctx, rivalId);
  return matches ? NextResponse.json({ matches }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
