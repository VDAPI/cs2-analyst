import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { loadHeatEvents, readableOnMap } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";

/**
 * GET /api/heatmap?map=de_mirage&matches=id1,id2
 *
 * Every kill of the picked matches on one map (killer and victim with heights
 * and position names). Only the viewer's own matches and their teams' matches;
 * other ids are ignored. Filters (lineup, side, player) run in the browser.
 */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const map = params.get("map");
  const wanted = params.get("matches")?.split(",").filter(Boolean) ?? [];
  if (!map || wanted.length === 0) {
    return NextResponse.json({ error: "map and matches are required" }, { status: 400 });
  }
  const matches = await readableOnMap(prisma, session.user.id, map, wanted);
  if (matches.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ matches, events: await loadHeatEvents(prisma, session.user.id, map, matches) });
}
