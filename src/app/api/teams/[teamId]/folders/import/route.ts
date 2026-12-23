import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { importOldFolders } from "@/lib/team/rival-import";
import { canManageRivals } from "@/lib/team/roster";

/** POST /api/teams/[teamId]/folders/import — the user's own team-analysis folders become the team's rivals. */
export async function POST(_req: Request, { params }: { params: Promise<{ teamId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageRivals(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await importOldFolders(prisma, ctx, session.user.id));
}
