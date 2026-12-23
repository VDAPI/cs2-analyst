/**
 * Place names for lineups, the same on the screen, in the .cfg and in the daily
 * routine: the zones drawn on /callouts first (the player's team's own on top),
 * then the demo's callouts under the names players use.
 */
import type { PrismaClient } from "@prisma/client";
import { getPlaceLookup } from "@/lib/analysis/persist-utility";
import type { Point3 } from "@/lib/analysis/utility";
import { lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { withZones } from "@/lib/team/zones";

const DROPS = [0, 128, 256, 384];

export async function lineupPlaces(prisma: PrismaClient, userId: string, map: string, team?: string): Promise<(p: Point3) => string | null> {
  const teamId = team ?? (await positionsTeamId(prisma, userId));
  const [{ zones }, base] = await Promise.all([loadMapLanes(prisma, map, teamId), getPlaceLookup(prisma, map)]);
  const zoned = withZones(zones, base, map);
  // A flash or a smoke can go off in the air, above any callout: name the place under it.
  const under = (p: Point3) => DROPS.reduce<string | null>((name, drop) => name ?? zoned({ ...p, z: p.z - drop }), null);
  return (p) => {
    const name = under(p);
    return name ? shortPlace(lanesKey(map, teamId), name) : null;
  };
}
