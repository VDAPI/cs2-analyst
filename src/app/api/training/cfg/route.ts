import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { canTrain } from "@/lib/analysis/lineups";
import type { GrenadeKind } from "@/lib/analysis/utility";
import { planContent } from "@/lib/coach/persist";
import { weekStartOf } from "@/lib/coach/plan";
import { getT } from "@/lib/i18n/server";
import { cfgFileName, cfgKeys, lineupPracticeCfg, MAX_CFG_LINEUPS, routineCfg } from "@/lib/training/cfg";
import { loadLineupBase, loadWays } from "@/lib/lineups/base";
import { lineupPlaces } from "@/lib/lineups/names";
import { loadMastered } from "@/lib/lineups/persist";
import type { Way } from "@/lib/lineups/view";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { loadRoutineLineups } from "@/lib/training/persist";
import { buildRoutine, planDayOf, weekdayName } from "@/lib/training/routine";
import { formatDate } from "@/lib/utils/formatters";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";

const TYPES: GrenadeKind[] = ["SMOKE", "FLASH", "HE", "MOLOTOV"];

function file(name: string, body: string) {
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * GET /api/training/cfg — downloadable CS2 configs (S22).
 * - `?kind=lineups&map=de_mirage[&type=SMOKE][&keys=id1,id2&no=3,16][&all=1]`:
 *   grenade practice config with one alias per lineup: the given ones, in that
 *   order and under those numbers (cs2a_3, cs2a_16),
 *   else the map's library (without the mastered ones). Only lineups one spot
 *   is enough for and the player may see, under the names the screen shows.
 * - `?kind=routine[&day=0-6][&player=<steamId>]`: this week's plan day (default: today) as a config.
 */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;
  const url = new URL(req.url);
  const { t, locale } = await getT();
  const today = formatDate(new Date().toISOString());

  if (url.searchParams.get("kind") === "routine") {
    const now = new Date();
    const dayParam = Number(url.searchParams.get("day"));
    const day = Number.isInteger(dayParam) && dayParam >= 0 && dayParam <= 6 && url.searchParams.has("day") ? dayParam : planDayOf(now);
    // A plan per player: the one on screen (?player=), else the latest.
    const steamId = url.searchParams.get("player") || undefined;
    const row = await prisma.trainingPlan.findFirst({
      where: { userId, weekStart: weekStartOf(now), steamId },
      orderBy: { updatedAt: "desc" },
    });
    const plan = row ? planContent(row) : null;
    if (!plan) return NextResponse.json({ error: "No plan this week" }, { status: 404 });
    const mapName = plan.map ? mapDisplayName(plan.map) : null;
    const routine = buildRoutine(plan, day, locale, mapName, t);
    const lineups = await loadRoutineLineups(prisma, userId, plan.map, routine);
    const dayDate = new Date(`${plan.weekStart}T12:00:00Z`);
    dayDate.setUTCDate(dayDate.getUTCDate() + day);
    return file(
      cfgFileName("routine"),
      routineCfg({ routine, dayName: weekdayName(day, locale), date: formatDate(dayDate), mapName, lineups, locale })
    );
  }

  const map = url.searchParams.get("map") ?? "";
  if (!MAP_CONFIGS[map]) return NextResponse.json({ error: "Unknown map" }, { status: 400 });
  const type = url.searchParams.get("type") as GrenadeKind | null;
  const picked = cfgKeys(url.searchParams);
  const placeOf = await lineupPlaces(prisma, userId, map);
  let lineups: Array<Way & { no?: number }>;
  if (picked) {
    const ways = await loadWays(prisma, userId, map, picked.map((p) => p.key), placeOf);
    lineups = picked.flatMap(({ key, no }) => {
      const way = ways.get(key);
      return way && canTrain(way) ? [{ ...way, no }] : [];
    });
  } else {
    const base = await loadLineupBase(prisma, map, placeOf, userId);
    const mastered = url.searchParams.get("all") === "1" ? null : await loadMastered(prisma, userId, map);
    lineups = base.filter((l) => l.type !== "DECOY" && canTrain(l) && (!type || !TYPES.includes(type) || l.type === type) && !mastered?.has(l.key));
  }
  return file(
    cfgFileName("lineups", map),
    lineupPracticeCfg({ map, mapName: mapDisplayName(map), lineups: lineups.slice(0, MAX_CFG_LINEUPS), locale, date: today })
  );
}
