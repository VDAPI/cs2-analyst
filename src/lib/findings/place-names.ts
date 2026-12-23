import { getPlaceLookup } from "@/lib/analysis/persist-utility";
import { prisma } from "@/lib/db/prisma";
import { lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { withZones } from "@/lib/team/zones";
import type { Point } from "./player-history";

/** One name per place on every map: drawn zones, then callouts, in the players' short form. Without a viewer (public pages) the shared zones. */
export async function loadPlaceNames(userId: string | null, maps: string[]): Promise<(map: string, p: Point) => string | null> {
  const teamId = userId ? await positionsTeamId(prisma, userId) : undefined;
  const lookups = new Map(
    await Promise.all(
      [...new Set(maps)].map(async (map) => {
        const [{ zones }, base] = await Promise.all([loadMapLanes(prisma, map, teamId), getPlaceLookup(prisma, map)]);
        return [map, withZones(zones, base, map)] as const;
      })
    )
  );
  return (map, p) => {
    const name = lookups.get(map)?.(p);
    return name ? shortPlace(lanesKey(map, teamId), name) : null;
  };
}
