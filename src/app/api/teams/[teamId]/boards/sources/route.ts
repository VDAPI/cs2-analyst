import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getTeamContext } from "@/lib/team/load";
import { loadBoardSources } from "@/lib/team/board-sources";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** GET /api/teams/[teamId]/boards/sources — rivals and played rounds a new tactic can start from. */
export async function GET(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await loadBoardSources(prisma, ctx));
}
