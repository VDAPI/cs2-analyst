import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { loadTeamZones, loadZones } from "@/lib/team/map-lanes-load";
import { canManageContent, MAX_TEAM_ZONES } from "@/lib/team/roster";
import { acceptedRows, acceptSchema, undoSchema, undoWhere } from "@/lib/team/zone-proposals";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** The team's id when the caller may change its zones, else the refusal. */
async function editor(params: Props["params"]) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageContent(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return teamId;
}

/**
 * POST /api/teams/[teamId]/zones/proposals — accept ready-made zones for one
 * team. Only adds the team's own rows; shared zones and the ones the team drew
 * stay as they are.
 */
export async function POST(req: Request, { params }: Props) {
  const teamId = await editor(params);
  if (typeof teamId !== "string") return teamId;
  const parsed = acceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { map, id } = parsed.data;
  const [zones, own, count] = await Promise.all([
    loadZones(prisma, map, teamId),
    loadTeamZones(prisma, map, teamId),
    prisma.teamMapZone.count({ where: { teamId, map } }),
  ]);
  const hidden = own.filter((z) => z.hidden);
  const rows = acceptedRows(map, zones, id, hidden);
  if (count + rows.length > MAX_TEAM_ZONES) return NextResponse.json({ error: "Zone limit", code: "limit", max: MAX_TEAM_ZONES }, { status: 409 });
  const at = new Date();
  const added = await prisma.teamMapZone.createManyAndReturn({ data: rows.map((r) => ({ ...r, teamId, updatedAt: at })), select: { id: true } });
  return NextResponse.json({ created: added.length, ids: added.map((z) => z.id), at }, { status: added.length > 0 ? 201 : 200 });
}

/** DELETE /api/teams/[teamId]/zones/proposals — take one accept back; a zone changed since stays (`undoWhere`). */
export async function DELETE(req: Request, { params }: Props) {
  const teamId = await editor(params);
  if (typeof teamId !== "string") return teamId;
  const parsed = undoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { map, ids } = parsed.data;
  const { count } = await prisma.teamMapZone.deleteMany({ where: { ...undoWhere(parsed.data), teamId } });
  const kept = await prisma.teamMapZone.count({ where: { teamId, map, id: { in: ids } } });
  return NextResponse.json({ removed: count, kept });
}
