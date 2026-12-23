/**
 * Place names for lineups, the same on the screen, in the .cfg and in the daily
 * routine: the zones drawn on /callouts first (the player's team's own on top),
 * then the demo's callouts under the names players use.
 */
import type { PrismaClient } from "@prisma/client";
import { getPlaceLookup } from "@/lib/analysis/persist-utility";
import type { Point3 } from "@/lib/analysis/utility";
import { placeUnder } from "@/lib/analysis/utility-place";
import { lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { withZones } from "@/lib/team/zones";

export async function lineupPlaces(prisma: PrismaClient, userId: string, map: string, team?: string): Promise<(p: Point3) => string | null> {
  const teamId = team ?? (await positionsTeamId(prisma, userId));
  const [{ zones }, base] = await Promise.all([loadMapLanes(prisma, map, teamId), getPlaceLookup(prisma, map)]);
  const zoned = placeUnder(map, withZones(zones, base, map));
  return (p) => {
    const name = zoned(p);
    return name ? shortPlace(lanesKey(map, teamId), name) : null;
  };
}
