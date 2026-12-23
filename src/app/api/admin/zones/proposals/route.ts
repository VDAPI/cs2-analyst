import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getAdminUser } from "@/lib/admin/session";
import { loadZones } from "@/lib/team/map-lanes-load";
import { acceptedRows, acceptSchema, undoSchema, undoWhere } from "@/lib/team/zone-proposals";

/**
 * POST /api/admin/zones/proposals — accept ready-made zones for everyone.
 * Only adds rows, and only ones that don't collide with a zone that is there
 * now (checked here again, not trusted from the page).
 */
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = acceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { map, id } = parsed.data;
  const rows = acceptedRows(map, await loadZones(prisma, map), id);
  const at = new Date();
  const added = await prisma.mapZone.createManyAndReturn({ data: rows.map((r) => ({ ...r, updatedAt: at })), select: { id: true } });
  console.log(`[admin] zone proposals ${map}: ${added.length} accepted by=${admin.id}`);
  return NextResponse.json({ created: added.length, ids: added.map((z) => z.id), at }, { status: added.length > 0 ? 201 : 200 });
}

/** DELETE /api/admin/zones/proposals — take one accept back; a zone changed since stays (`undoWhere`). */
export async function DELETE(req: Request) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = undoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { map, ids } = parsed.data;
  const { count } = await prisma.mapZone.deleteMany({ where: undoWhere(parsed.data) });
  const kept = await prisma.mapZone.count({ where: { map, id: { in: ids } } });
  console.log(`[admin] zone proposals ${map}: ${count} taken back, ${kept} kept by=${admin.id}`);
  return NextResponse.json({ removed: count, kept });
}
