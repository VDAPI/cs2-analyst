/**
 * The place a grenade went off at, one rule for every screen (/grenades and
 * /lineups): a flash or an HE explodes in the air, above any callout, so it
 * gets the name of the ground under it. Pure, `npm run test:utility-verdict`.
 */
import { floorOf } from "@/lib/canvas/radar";
import { radarConfigFor } from "@/lib/utils/maps";
import type { Point3 } from "./utility";

/** How far down the ground is looked for, in steps of one callout cell (units). */
export const LANDING_DROPS = [0, 128, 256, 384, 512, 640, 768];

/** `placeOf` asked at the point and then below it, never through to the map's lower floor. */
export function placeUnder(map: string, placeOf: (p: Point3) => string | null): (p: Point3) => string | null {
  const config = radarConfigFor(map);
  return (p) => {
    for (const drop of LANDING_DROPS) {
      const z = p.z - drop;
      if (floorOf(config, z) !== floorOf(config, p.z)) return null;
      const name = placeOf({ ...p, z });
      if (name) return name;
    }
    return null;
  };
}
