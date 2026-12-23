/**
 * Callouts for the tactic board: polygons in board coordinates, smallest
 * first, so the browser can name the spot under a token ("Con", "Triple")
 * without knowing the map. The team's zones win, then the shared ones, then
 * the ready-made names of zone-proposals where nobody drew anything.
 */
import type { PrismaClient } from "@prisma/client";
import { getMapConfig } from "@/lib/utils/maps";
import { worldToBoard, type XY } from "./board";
import type { BoardPlace } from "./board-place-name";
import { loadZones } from "./map-lanes-load";
import { splitProposals, zoneProposals } from "./zone-proposals";
import { smallestFirst } from "./zones";

export async function loadBoardPlaces(prisma: PrismaClient, map: string, teamId: string): Promise<BoardPlace[]> {
  const config = getMapConfig(map);
  if (!config) return [];
  const drawn = await loadZones(prisma, map, teamId);
  const zones = [...drawn, ...splitProposals(zoneProposals(map), drawn).ready.map((p) => ({ name: p.name, level: p.level, points: p.points }))];
  const lower = config.lower;
  return smallestFirst(zones).map((z) => ({
    name: z.name,
    points: z.points.map(([x, y]): XY => {
      const p = worldToBoard(config, x, y, z.level === "lower" && lower ? lower.below - 1 : null);
      return [p.x, p.y];
    }),
  }));
}
