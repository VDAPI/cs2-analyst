import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { getTeamContext } from "@/lib/team/load";
import { roundBoard, siteLetters } from "@/lib/team/board-round";
import { loadBoardSources, loadRivalSources, loadRoundPlays, type RoundLook } from "@/lib/team/board-sources";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** GET /api/teams/[teamId]/boards/sources — rivals and played rounds a new tactic can start from; `?rival=<id>` that rival's matches; `?match=<id>` its rounds by play; with `&round=<n>` that round as a tactic, to look at. */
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
    const round = Number(searchParams.get("round"));
    if (round) {
      const rival = rivalId ? await prisma.teamRival.findFirst({ where: { id: rivalId, teamId }, select: { id: true, steamIds: true } }) : null;
      const made = rivalId && !rival ? "missing" : await roundBoard(prisma, t, ctx, { matchId, round, rival });
      if (made === "missing") return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (made === "empty") return NextResponse.json({ error: "No positions" }, { status: 422 });
      const look: RoundLook = { name: made.name, map: made.map, side: made.side, steps: made.data.steps, sites: await siteLetters(prisma, made.map) };
      return NextResponse.json(look);
    }
    const plays = await loadRoundPlays(prisma, t, ctx, matchId, rivalId);
    return plays ? NextResponse.json({ plays }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!rivalId) return NextResponse.json(await loadBoardSources(prisma, ctx));
  const matches = await loadRivalSources(prisma, ctx, rivalId);
  return matches ? NextResponse.json({ matches }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
