import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { humanizePlace, PLACE_CELL } from "@/lib/analysis/places";
import { ACTIVE_DUTY_MAPS, MAP_CONFIGS } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { lanesKey, mapLanes, placeKey, placeRole, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, loadTeamZones } from "@/lib/team/map-lanes-load";
import { zoneRadar } from "@/lib/canvas/zone-radar";
import { openProposals } from "@/lib/team/zone-proposals";
import { onZoneLevel, sameFloor } from "@/lib/team/zones";
import { canManageContent } from "@/lib/team/roster";
import { currentUserIsAdmin } from "@/lib/admin/session";
import { CalloutMap } from "@/components/maps/callout-map";
import type { CalloutCell, CalloutPlace } from "@/components/maps/callout-types";

/** A name above another one needs this many times its samples to be the one drawn (the crane over Hut on Nuke). */
const ABOVE = 1.2;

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

  const [cellMaps, zoneMaps, memberships, isAdmin] = await Promise.all([
    prisma.mapPlaceCell.groupBy({ by: ["map"] }),
    prisma.mapZone.groupBy({ by: ["map"] }),
    prisma.teamMember.findMany({
      where: { userId: session.user.id },
      orderBy: { joinedAt: "asc" },
      select: { role: true, team: { select: { id: true, name: true } } },
    }),
    currentUserIsAdmin(),
  ]);
  // The pool first, then maps out of it that already have data (Train, Overpass…).
  const others = [...cellMaps, ...zoneMaps].map((c) => c.map).filter((m) => MAP_CONFIGS[m] && !ACTIVE_DUTY_MAPS.includes(m));
  const maps = [...ACTIVE_DUTY_MAPS, ...[...new Set(others)].sort()];
  const map = maps.includes(query.map ?? "") ? query.map! : "de_mirage";
  const { config, mode: floorMode, lowerBelow } = zoneRadar(map, query.level ?? "");
  // Two floors that overlap on the picture show one at a time.
  const level = floorMode === "switch" ? (query.level === "lower" ? "lower" : "upper") : "";

  const member = memberships.find((m) => m.team.id === query.team);
  const teamId = member?.team.id;
  const [rows, { overrides, zones }, teamRows] = await Promise.all([
    prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true }, orderBy: [{ cz: "asc" }, { count: "desc" }, { place: "asc" }] }),
    loadMapLanes(prisma, map, teamId),
    teamId ? loadTeamZones(prisma, map, teamId) : Promise.resolve([]),
  ]);
  // One name per 2D cell and floor: the most sampled across heights, from the ground up.
  const best = new Map<string, CalloutCell>();
  const samples = new Map<string, { count: number; floors: Set<string> }>();
  for (const r of rows) {
    const floor = lowerBelow == null ? "" : onZoneLevel("lower", (r.cz + 0.5) * PLACE_CELL, lowerBelow) ? "lower" : "upper";
    if (level && floor !== level) continue;
    const key = `${r.cx}|${r.cy}|${floor}`;
    const other = best.get(key);
    if (!other || r.count > other.count * ABOVE)
      best.set(key, { x: (r.cx + 0.5) * PLACE_CELL, y: (r.cy + 0.5) * PLACE_CELL, place: r.place, count: r.count, level: floor });
    const seen = samples.get(r.place) ?? { count: 0, floors: new Set<string>() };
    samples.set(r.place, seen);
    seen.count += r.count;
    seen.floors.add(floor);
  }
  const editable = member ? canManageContent(member.role) : isAdmin;
  const edited = new Set(overrides.map((o) => o.place));
  const key = lanesKey(map, teamId);
  const lanes = mapLanes(key);
  const places: CalloutPlace[] = [...samples.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .map(([raw, { floors }]) => {
      const human = humanizePlace(raw);
      // A name on both floors says what holds without knowing the floor.
      const role = placeRole(key, human, floors.size === 1 ? [...floors][0] : undefined);
      return { raw, human, short: shortPlace(key, human), ...role, edited: edited.has(placeKey(raw)) };
    });

  const hiddenZones = teamRows.filter((z) => z.hidden);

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
      hiddenZones={hiddenZones}
      proposals={editable ? openProposals(map, zones, hiddenZones) : { ready: [], skipped: [] }}
      options={{
        ctSpots: lanes?.ctSpots.map((c) => c.name) ?? [],
        laneA: lanes?.lanes.A.map((l) => l.name) ?? [],
        laneB: lanes?.lanes.B.map((l) => l.name) ?? [],
      }}
    />
  );
}
