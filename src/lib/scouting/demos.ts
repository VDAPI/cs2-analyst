/**
 * What the viewer's own analysed demos say about the players of a room: how
 * often they were met on a map and the CT spot they keep returning to. Read
 * from the stored samples (NormSample), nothing is analysed here.
 */
import type { PrismaClient } from "@prisma/client";
import type { SideProfile } from "@/lib/roles/roles";
import { ctSpotOf, lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import type { DemoScout } from "./analysis";

/** A CT spot is a habit from this many rounds and this share of them. */
const HABIT_ROUNDS = 4;
const HABIT_SHARE = 0.4;
/** Newest samples read per player: an own teammate is in every demo and must not push the others out. */
const MATCHES_PER_PLAYER = 30;

export interface DemoSample {
  steamId: string;
  map: string;
  matchId: string;
  /** CT setup callouts, one per round with a known spot. */
  places: string[];
}

/** Samples (newest first) → one row per player and map. Pure. */
export function summarizeDemos(samples: DemoSample[]): DemoScout[] {
  const groups = new Map<string, DemoSample[]>();
  for (const s of samples) {
    const key = `${s.steamId}:${s.map}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((rows) => {
    const counts = new Map<string, number>();
    for (const place of rows.flatMap((r) => r.places)) counts.set(place, (counts.get(place) ?? 0) + 1);
    const of = [...counts.values()].reduce((a, b) => a + b, 0);
    const [top] = [...counts].sort((a, b) => b[1] - a[1]);
    const habit = top && top[1] >= HABIT_ROUNDS && top[1] / of >= HABIT_SHARE;
    return {
      steamId: rows[0].steamId,
      map: rows[0].map,
      matches: rows.length,
      matchId: rows[0].matchId,
      ctSpot: habit ? { place: top[0], rounds: top[1], of } : null,
    };
  });
}

export async function loadDemoScouts(prisma: PrismaClient, userId: string, steamIds: string[]): Promise<DemoScout[]> {
  if (steamIds.length === 0) return [];
  const perPlayer = await Promise.all(
    steamIds.map((steamId) =>
      prisma.normSample.findMany({
        where: { steamId, side: "CT", match: { upload: { userId, deletedAt: null } } },
        orderBy: { match: { date: "desc" } },
        take: MATCHES_PER_PLAYER,
        select: {
          steamId: true,
          map: true,
          matchId: true,
          profile: true,
          match: { select: { totalTicks: true, scoreCT: true, scoreT: true } },
        },
      })
    )
  );
  const rows = perPlayer.flat();
  // Players' names for the spots, with the admin's and the team's corrections.
  const teamId = await positionsTeamId(prisma, userId);
  const maps = [...new Set(rows.map((r) => r.map))];
  await Promise.all(maps.map((map) => loadMapLanes(prisma, map, teamId)));
  const nameOf = (map: string, place: string) => {
    const key = lanesKey(map, teamId);
    return ctSpotOf(key, place) ?? shortPlace(key, place);
  };

  // The same demo uploaded twice is one match.
  const seen = new Set<string>();
  const samples: DemoSample[] = [];
  for (const r of rows) {
    const key = [r.steamId, r.map, r.match.totalTicks, r.match.scoreCT, r.match.scoreT].join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    const spots = (r.profile as SideProfile | null)?.roundSpots ?? [];
    samples.push({
      steamId: r.steamId,
      map: r.map,
      matchId: r.matchId,
      places: spots.map((s) => s.place).filter((p): p is string => p !== null).map((p) => nameOf(r.map, p)),
    });
  }
  return summarizeDemos(samples);
}
