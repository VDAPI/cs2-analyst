import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getAdminUser } from "@/lib/admin/session";
import { loadZones } from "@/lib/team/map-lanes-load";
import { acceptedRows, acceptSchema } from "@/lib/team/zone-proposals";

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
  const { count } = await prisma.mapZone.createMany({ data: rows });
  console.log(`[admin] zone proposals ${map}: ${count} accepted by=${admin.id}`);
  return NextResponse.json({ created: count }, { status: count > 0 ? 201 : 200 });
}
