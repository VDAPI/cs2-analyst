/**
 * What the viewer's own analysed demos say about the players of a room: how
 * often they were met on a map and the CT spot they keep returning to. Read
 * from the stored samples (NormSample), nothing is analysed here.
 */
import type { PrismaClient } from "@prisma/client";
import type { SideProfile } from "@/lib/roles/roles";
import { ctSpotOf, lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { teamVisibleMatches } from "@/lib/team/load";
import type { DemoScout } from "./analysis";

/** A CT spot is a habit from this many rounds and this share of them. */
const HABIT_ROUNDS = 4;
const HABIT_SHARE = 0.4;
/** A habit older than this may be long gone. */
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
/** Newest samples used per player: an own teammate is in every demo and must not push the others out. */
const MATCHES_PER_PLAYER = 30;
/** …and read: some are matches of teammates that the viewer may not open. */
const READ_PER_PLAYER = 90;

export interface DemoSample {
  steamId: string;
  map: string;
  matchId: string;
  /** CT setup callouts, one per round with a known spot, and where exactly the player stood. */
  places: { name: string; round: number; at: [number, number, number] | null }[];
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Samples (newest first) → one row per player and map. Pure. */
export function summarizeDemos(samples: DemoSample[]): DemoScout[] {
  const groups = new Map<string, DemoSample[]>();
  for (const s of samples) {
    const key = `${s.steamId}:${s.map}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((rows) => {
    const counts = new Map<string, number>();
    const places = rows.flatMap((r) => r.places);
    for (const { name } of places) counts.set(name, (counts.get(name) ?? 0) + 1);
    const of = [...counts.values()].reduce((a, b) => a + b, 0);
    const [top] = [...counts].sort((a, b) => b[1] - a[1]);
    const habit = top && top[1] >= HABIT_ROUNDS && top[1] / of >= HABIT_SHARE;
    const stood = habit ? places.flatMap((p) => (p.name === top[0] && p.at ? [p.at] : [])) : [];
    // A place somebody really stood in, the closest to the middle of them all.
    const middle = stood.length > 0 ? ([0, 1, 2] as const).map((i) => median(stood.map((p) => p[i]))) : null;
    const off = (p: [number, number, number]) => Math.hypot(...p.map((v, i) => v - middle![i]));
    const at = middle && stood.reduce((best, p) => (off(p) < off(best) ? p : best));
    return {
      steamId: rows[0].steamId,
      map: rows[0].map,
      matches: rows.length,
      matchId: rows[0].matchId,
      round: (rows[0].places.find((p) => habit && p.name === top[0]) ?? rows[0].places[0])?.round ?? 1,
      ctSpot: habit ? { place: top[0], rounds: top[1], of, at } : null,
    };
  });
}

/** Demos the viewer may open: their own, and team and rival matches in teammates' libraries; only `map` once it is picked. */
export async function loadDemoScouts(prisma: PrismaClient, userId: string, steamIds: string[], map: string | null): Promise<DemoScout[]> {
  if (steamIds.length === 0) return [];
  const mates = await prisma.teamMember.findMany({
    where: { team: { members: { some: { userId } } } },
    select: { userId: true },
    distinct: ["userId"],
  });
  const libraries = [...new Set([userId, ...mates.map((m) => m.userId)])];
  const perPlayer = await Promise.all(
    steamIds.map((steamId) =>
      prisma.normSample.findMany({
        where: { steamId, side: "CT", ...(map && { map }), match: { upload: { userId: { in: libraries }, deletedAt: null, pro: false }, date: { gte: new Date(Date.now() - MAX_AGE_MS) } } },
        orderBy: { match: { date: "desc" } },
        take: READ_PER_PLAYER,
        select: {
          steamId: true,
          map: true,
          id: true,
          matchId: true,
          match: { select: { totalTicks: true, scoreCT: true, scoreT: true, upload: { select: { userId: true } } } },
        },
      })
    )
  );
  const found = perPlayer.flat();
  const foreign = [...new Set(found.filter((r) => r.match.upload?.userId !== userId).map((r) => r.matchId))];
  const allowed = await teamVisibleMatches(prisma, userId, foreign);
  const rows = perPlayer.flatMap((list) => list.filter((r) => r.match.upload?.userId === userId || allowed.has(r.matchId)).slice(0, MATCHES_PER_PLAYER));
  // The positions are the heavy part: only of the samples that count.
  const profiles = new Map((await prisma.normSample.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true, profile: true } })).map((p) => [p.id, p.profile]));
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
    const profile = (profiles.get(r.id) ?? null) as SideProfile | null;
    const spots = profile?.roundSpots ?? [];
    // `spots` and `roundSpots` list the same rounds in the same order.
    const at = profile?.spots.length === spots.length ? profile.spots : [];
    samples.push({
      steamId: r.steamId,
      map: r.map,
      matchId: r.matchId,
      places: spots.flatMap((s, i) => (s.place === null ? [] : [{ name: nameOf(r.map, s.place), round: s.round, at: at[i] ?? null }])),
    });
  }
  return summarizeDemos(samples);
}
