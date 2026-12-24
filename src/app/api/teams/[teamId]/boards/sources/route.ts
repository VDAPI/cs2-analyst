import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getTeamContext } from "@/lib/team/load";
import { loadBoardSources, loadRivalSources } from "@/lib/team/board-sources";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** GET /api/teams/[teamId]/boards/sources — rivals and played rounds a new tactic can start from; `?rival=<id>` that rival's rounds. */
export async function GET(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rivalId = new URL(req.url).searchParams.get("rival");
  if (!rivalId) return NextResponse.json(await loadBoardSources(prisma, ctx));
  const matches = await loadRivalSources(prisma, ctx, rivalId);
  return matches ? NextResponse.json({ matches }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
