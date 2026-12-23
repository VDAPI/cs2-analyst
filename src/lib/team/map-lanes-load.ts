/**
 * Loads the admin's callout corrections (MapCallout) and drawn zones
 * (MapZone), with a team's own changes on top (TeamMapZone), and registers
 * them for the map-lanes lookups. Call before building a team breakdown or
 * the callout map, so edits on /callouts show up on the next page load.
 */
import type { PrismaClient } from "@prisma/client";
import { applyOverrides, hasTable, lanesKey, registerMapLanes, type CalloutOverride, type MapLanes } from "./map-lanes";
import { deriveLanes } from "./map-lanes-derive";
import { zoneProposals } from "./zone-proposals";
import { mergeTeamZones, parseZones, type Zone } from "./zones";

/** The team whose positions a user's analyses use: their first one. */
export async function positionsTeamId(prisma: PrismaClient, userId: string): Promise<string | undefined> {
  const member = await prisma.teamMember.findFirst({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { teamId: true } });
  return member?.teamId;
}

const ZONE_SELECT = { id: true, name: true, points: true, ctSpot: true, laneA: true, laneB: true, level: true } as const;

/** A team's rows on a map: own zones, versions of shared ones and hidden ones. */
export async function loadTeamZones(prisma: PrismaClient, map: string, teamId: string) {
  const rows = await prisma.teamMapZone.findMany({
    where: { map, teamId },
    orderBy: { createdAt: "asc" },
    select: { ...ZONE_SELECT, replacesZoneId: true, hidden: true },
  });
  const flags = new Map(rows.map((r) => [r.id, r]));
  return parseZones(rows).map((z) => ({ ...z, replacesZoneId: flags.get(z.id)!.replacesZoneId, hidden: flags.get(z.id)!.hidden }));
}

export async function loadZones(prisma: PrismaClient, map: string, teamId?: string): Promise<Zone[]> {
  const [rows, own] = await Promise.all([
    prisma.mapZone.findMany({ where: { map }, orderBy: { createdAt: "asc" }, select: ZONE_SELECT }),
    teamId ? loadTeamZones(prisma, map, teamId) : Promise.resolve([]),
  ]);
  return mergeTeamZones(parseZones(rows), own);
}

const derived = new Map<string, { samples: number; lanes: MapLanes | null }>();

/** The table of a map nobody wrote one for; worked out again when a new demo taught us more callouts. */
async function derivedLanes(prisma: PrismaClient, map: string): Promise<MapLanes | null> {
  if (hasTable(map) || zoneProposals(map).length === 0) return null;
  const { _sum } = await prisma.mapPlaceCell.aggregate({ where: { map }, _sum: { count: true } });
  const samples = _sum.count ?? 0;
  const hit = derived.get(map);
  if (hit?.samples === samples) return hit.lanes;
  const cells = await prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true } });
  const lanes = deriveLanes(map, cells, zoneProposals(map));
  derived.set(map, { samples, lanes });
  return lanes;
}

export async function loadMapLanes(
  prisma: PrismaClient,
  map: string,
  teamId?: string
): Promise<{ lanes: MapLanes | null; overrides: CalloutOverride[]; zones: Zone[] }> {
  const [overrides, zones, base] = await Promise.all([
    prisma.mapCallout.findMany({
      where: { map },
      select: { place: true, name: true, ctSpot: true, laneA: true, laneB: true },
    }),
    loadZones(prisma, map, teamId),
    derivedLanes(prisma, map),
  ]);
  // A zone is one more callout: its name, CT position and lanes.
  const lanes = applyOverrides(map, overrides, zones, base);
  registerMapLanes(lanesKey(map, teamId), lanes);
  return { lanes, overrides, zones };
}
