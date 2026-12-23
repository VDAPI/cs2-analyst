import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { loadZones } from "@/lib/team/map-lanes-load";
import { canManageContent, MAX_TEAM_ZONES } from "@/lib/team/roster";
import { acceptedRows, acceptSchema } from "@/lib/team/zone-proposals";

interface Props {
  params: Promise<{ teamId: string }>;
}

/**
 * POST /api/teams/[teamId]/zones/proposals — accept ready-made zones for one
 * team. Only adds the team's own rows; shared zones and the ones the team drew
 * stay as they are.
 */
export async function POST(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageContent(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = acceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { map, id } = parsed.data;
  const [zones, count] = await Promise.all([loadZones(prisma, map, teamId), prisma.teamMapZone.count({ where: { teamId, map } })]);
  const rows = acceptedRows(map, zones, id);
  if (count + rows.length > MAX_TEAM_ZONES) return NextResponse.json({ error: "Zone limit", code: "limit", max: MAX_TEAM_ZONES }, { status: 409 });
  const done = await prisma.teamMapZone.createMany({ data: rows.map((r) => ({ ...r, teamId })) });
  return NextResponse.json({ created: done.count }, { status: done.count > 0 ? 201 : 200 });
}
