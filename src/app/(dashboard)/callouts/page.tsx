import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { humanizePlace, PLACE_CELL } from "@/lib/analysis/places";
import { ACTIVE_DUTY_MAPS, MAP_CONFIGS } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { ctSpotOf, lanesKey, mapLanes, placeKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, loadTeamZones } from "@/lib/team/map-lanes-load";
import { zoneRadar } from "@/lib/canvas/zone-radar";
import { splitProposals, zoneProposals } from "@/lib/team/zone-proposals";
import { onZoneLevel, sameFloor } from "@/lib/team/zones";
import { canManageContent } from "@/lib/team/roster";
import { currentUserIsAdmin } from "@/lib/admin/session";
import { CalloutMap } from "@/components/maps/callout-map";
import type { CalloutCell, CalloutPlace } from "@/components/maps/callout-types";

interface Props {
  searchParams: Promise<{ map?: string; team?: string; level?: string }>;
}

/**
 * /callouts — every map of the tournament pool (and any other map with data):
 * the position names the demos give (the game's own nav-mesh callouts, learned
 * per 128-unit cell), the zones somebody drew and ready-made ones to accept,
 * on the radar, with the names every player's analysis uses. A map without
 * demos starts as an empty radar. With ?team= a team member sees the team's
 * version, and its owner or coach changes it for the team only.
 */
export default async function CalloutsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login?callbackUrl=/callouts");
  const query = await searchParams;

  const [cellMaps, zoneMaps] = await Promise.all([
    prisma.mapPlaceCell.groupBy({ by: ["map"] }),
    prisma.mapZone.groupBy({ by: ["map"] }),
  ]);
  // The pool first, then maps out of it that already have data (Train, Overpass…).
  const others = [...cellMaps, ...zoneMaps].map((c) => c.map).filter((m) => MAP_CONFIGS[m] && !ACTIVE_DUTY_MAPS.includes(m));
  const maps = [...ACTIVE_DUTY_MAPS, ...[...new Set(others)].sort()];
  const map = maps.includes(query.map ?? "") ? query.map! : "de_mirage";
  const { config, mode: floorMode, lowerBelow } = zoneRadar(map, query.level ?? "");
  // Two floors that overlap on the picture show one at a time.
  const level = floorMode === "switch" ? (query.level === "lower" ? "lower" : "upper") : "";

  const rows = await prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true } });
  // One name per 2D cell and floor (the most sampled across heights).
  const best = new Map<string, CalloutCell>();
  const samples = new Map<string, number>();
  for (const r of rows) {
    const floor = lowerBelow == null ? "" : onZoneLevel("lower", (r.cz + 0.5) * PLACE_CELL, lowerBelow) ? "lower" : "upper";
    if (level && floor !== level) continue;
    const key = `${r.cx}|${r.cy}|${floor}`;
    if (r.count > (best.get(key)?.count ?? 0))
      best.set(key, { x: (r.cx + 0.5) * PLACE_CELL, y: (r.cy + 0.5) * PLACE_CELL, place: r.place, count: r.count, level: floor });
    samples.set(r.place, (samples.get(r.place) ?? 0) + r.count);
  }
  const memberships = await prisma.teamMember.findMany({
    where: { userId: session.user.id },
    orderBy: { joinedAt: "asc" },
    select: { role: true, team: { select: { id: true, name: true } } },
  });
  const member = memberships.find((m) => m.team.id === query.team);
  const teamId = member?.team.id;
  const [{ overrides, zones }, isAdmin, teamRows] = await Promise.all([
    loadMapLanes(prisma, map, teamId),
    currentUserIsAdmin(),
    teamId ? loadTeamZones(prisma, map, teamId) : Promise.resolve([]),
  ]);
  const editable = member ? canManageContent(member.role) : isAdmin;
  const edited = new Set(overrides.map((o) => o.place));
  const key = lanesKey(map, teamId);
  const lanes = mapLanes(key);
  const laneIn = (raw: string, site: "A" | "B") => lanes?.lanes[site].find((l) => l.places.includes(placeKey(raw)))?.name ?? "";
  const places: CalloutPlace[] = [...samples.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([raw]) => {
      const human = humanizePlace(raw);
      return { raw, human, short: shortPlace(key, human), ctSpot: ctSpotOf(key, human) ?? "", laneA: laneIn(human, "A"), laneB: laneIn(human, "B"), edited: edited.has(placeKey(raw)) };
    });

  return (
    <CalloutMap
      key={`${map}|${level}|${teamId ?? ""}`}
      map={map}
      maps={maps.map((m) => ({ name: m, label: mapDisplayName(m) }))}
      config={config}
      floorMode={floorMode}
      level={level}
      lowerBelow={lowerBelow}
      cellSize={PLACE_CELL}
      cells={[...best.values()]}
      places={places}
      zones={level ? zones.filter((z) => sameFloor(z.level, level)) : zones}
      editable={editable}
      teams={memberships.map((m) => m.team)}
      teamId={teamId}
      hiddenZones={teamRows.filter((z) => z.hidden)}
      proposals={editable ? splitProposals(zoneProposals(map), zones) : { ready: [], skipped: [] }}
      options={{
        ctSpots: lanes?.ctSpots.map((c) => c.name) ?? [],
        laneA: lanes?.lanes.A.map((l) => l.name) ?? [],
        laneB: lanes?.lanes.B.map((l) => l.name) ?? [],
      }}
    />
  );
}
