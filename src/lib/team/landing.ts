/**
 * The callout a grenade went off at. A flash bursts high above the ground and
 * a smoke can land on a ledge nobody walks on: the ground right under it gives
 * the name, else the closest callout on that floor. A made-up "Mid" never does.
 *
 * Pure module, covered by `npm run test:team`.
 */
import { humanizePlace, PLACE_CELL, type PlaceCell } from "@/lib/analysis/places";
import { placeUnder } from "@/lib/analysis/utility-place";
import { floorOf } from "@/lib/canvas/radar";
import { radarConfigFor } from "@/lib/utils/maps";
import type { Point3 } from "./antistrat";

/** `place` = the names a position has (drawn zones, then callouts); `cells` = the map's callout samples. */
export function landingPlace(map: string, place: (p: Point3) => string | null, cells: PlaceCell[]): (p: Point3) => string | null {
  const under = placeUnder(map, place);
  const config = radarConfigFor(map);
  const at = (c: PlaceCell): Point3 => ({ x: (c.cx + 0.5) * PLACE_CELL, y: (c.cy + 0.5) * PLACE_CELL, z: (c.cz + 0.5) * PLACE_CELL });
  return (p) => {
    const below = under(p);
    if (below) return below;
    let best: PlaceCell | null = null;
    let bestD = Infinity;
    for (const c of cells) {
      const q = at(c);
      if (floorOf(config, q.z) !== floorOf(config, p.z)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    // The drawn zones have the last word there too.
    return best ? (place(at(best)) ?? humanizePlace(best.place)) : null;
  };
}
