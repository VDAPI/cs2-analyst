import type { PrismaClient } from "@prisma/client";
import { mergeSites, siteCentresFromCells, siteCentresFromPlants, type SiteCentres } from "@/lib/analysis/sites";

/** Where a map's bombsites are, for their letters on the 2D map: from callouts, else from this match's plants. */
export async function loadSites(prisma: PrismaClient, matchId: string, map: string): Promise<SiteCentres> {
  const cells = await prisma.mapPlaceCell.findMany({
    where: { map, place: { contains: "bombsite", mode: "insensitive" } },
    select: { cx: true, cy: true, cz: true, place: true, count: true },
  });
  const known = siteCentresFromCells(cells);
  if (known.A && known.B) return known;
  const plants = await prisma.bombEvent.findMany({
    where: { type: "PLANTED", round: { matchId } },
    select: { type: true, site: true, posX: true, posY: true, posZ: true },
  });
  return mergeSites(known, siteCentresFromPlants(plants));
}
