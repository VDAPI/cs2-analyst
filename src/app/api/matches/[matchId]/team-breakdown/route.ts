import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { getT } from "@/lib/i18n/server";
import { getMatchTeamReport } from "@/lib/team/map-report";
import { roundsCsv } from "@/lib/team/breakdown-text";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";

/** GET /api/matches/[matchId]/team-breakdown?side=CT|T — the team breakdown's rounds as CSV. */
export async function GET(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await ctx.params;
  const where = await ownMatchWhere(matchId, { allowAdmin: true, allowTeam: true });
  if (!where || !(await prisma.match.findFirst({ where, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const side = new URL(req.url).searchParams.get("side") === "T" ? "T" : "CT";
  const session = await getServerSession(authOptions);
  const teamId = session?.user?.id ? await positionsTeamId(prisma, session.user.id) : undefined;
  const report = await getMatchTeamReport(prisma, matchId, side, teamId);
  if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await loadMapLanes(prisma, report.matches[0]?.map ?? "", teamId);
  const { t } = await getT();
  return new NextResponse(roundsCsv(t, report), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="analiza-druzyny-${report.matches[0]?.map ?? "mecz"}-${side}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
