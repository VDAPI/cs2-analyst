import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { sendTeamTest } from "@/lib/discord/team";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { canManageContent } from "@/lib/team/roster";

/** POST /api/teams/[teamId]/discord-test — the owner or coach posts a test message to the team's channel. */
export async function POST(_req: Request, { params }: { params: Promise<{ teamId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("discordTest", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageContent(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const result = await sendTeamTest(prisma, teamId);
  return NextResponse.json({ result }, { status: result === "sent" ? 200 : result === "gone" ? 410 : 502 });
}
