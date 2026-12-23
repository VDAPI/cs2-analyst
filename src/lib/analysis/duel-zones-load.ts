/**
 * DB side of /heatmaps: which matches a viewer may open there, whose side is
 * whose, the kills as events, and the shapes the positions are drawn from.
 * Rules live in the pure `duel-zones.ts`.
 */
import type { PrismaClient } from "@prisma/client";
import { ownScore } from "@/lib/match-score";
import { detectTeams } from "@/lib/team/detect";
import { findTeamMatches, getTeamContext, uniqueDemos } from "@/lib/team/load";
import { ctSpotOf, lanesKey, placeKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { rivalSideInMatch } from "@/lib/team/roster";
import { lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { onZoneLevel, withZones, type Zone } from "@/lib/team/zones";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { createSideResolver } from "@/lib/utils/sideSplit";
import { DEFAULT_MATCHES, heatEvents, type HeatEvent, type Region, type Side } from "./duel-zones";
import { resolveFocus, type Focus } from "./duel-zones-focus";
import { placeRegions, type RegionPlace } from "./duel-zones-regions";
import { getPlaceLookup } from "./persist-utility";
import { humanizePlace, PLACE_CELL } from "./places";
import { siteCentresFromCells } from "./sites";
import { TRADE_WINDOW_S } from "./tactics";

/** Newest matches offered on a map. */
const MAP_MATCH_LIMIT = 100;

export interface HeatMatch {
  id: string;
  map: string;
  date: string;
  /** The followed lineup's score first; CT finishers first when nobody is followed. */
  score: [number, number];
  /** Saved rival's name, else the other lineup's best fragger "+4". */
  rival: string;
  /** End-of-match side of the followed lineup, null when it did not play. */
  side: Side | null;
}

export interface HeatPlayer {
  id: string;
  name: string;
  /** End-of-match side per match. */
  team: Record<string, Side>;
}

export interface HeatScope {
  matches: HeatMatch[];
  players: HeatPlayer[];
  focus: Pick<Focus, "mode" | "names">;
}

const MATCH_SELECT = {
  id: true,
  map: true,
  date: true,
  totalTicks: true,
  scoreCT: true,
  scoreT: true,
  players: { select: { steamId: true, name: true, team: true, kills: true } },
} as const;

/** The viewer's teams with their rosters and saved rivals, the one they joined first on top. */
async function viewerTeams(prisma: PrismaClient, userId: string) {
  const rows = await prisma.teamMember.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { teamId: true } });
  const teams = await Promise.all(
    rows.map(async ({ teamId }) => {
      const [ctx, rivals] = await Promise.all([
        getTeamContext(prisma, userId, teamId),
        prisma.teamRival.findMany({ where: { teamId }, select: { name: true, steamIds: true } }),
      ]);
      return ctx && { ctx, rivals };
    })
  );
  return teams.filter((t) => t !== null);
}

type Teams = Awaited<ReturnType<typeof viewerTeams>>;

/** The viewer's own matches and their teams' matches, one row per demo, newest first. */
async function readableMatchIds(prisma: PrismaClient, userId: string, teams: Teams, map?: string): Promise<string[]> {
  const [own, ...shared] = await Promise.all([
    prisma.match.findMany({
      where: { ...(map && { map }), upload: { kind: "PLAYER", userId, deletedAt: null } },
      select: MATCH_SELECT,
      orderBy: { date: "desc" },
    }),
    ...teams.map((t) => findTeamMatches(prisma, t.ctx)),
  ]);
  // The viewer's copy of a demo comes first, so it is the one kept.
  return uniqueDemos([...own, ...shared.flat().filter((m) => !map || m.map === map)])
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((m) => m.id);
}

/** Matches with the side of the lineup the screen follows; `ids` must already be readable by the viewer. */
export async function heatScope(prisma: PrismaClient, userId: string, ids: string[], knownTeams?: Teams): Promise<HeatScope> {
  const [teams, viewerSide, rows] = await Promise.all([
    knownTeams ?? viewerTeams(prisma, userId),
    loadViewerSide(prisma, userId),
    prisma.match.findMany({ where: { id: { in: ids } }, select: MATCH_SELECT, orderBy: { date: "desc" } }),
  ]);
  const focus = resolveFocus(rows, (m) => viewerSide(m.players), (matches) => {
    const main = detectTeams(
      matches.flatMap((m) =>
        (["CT", "T"] as const).map((side) => ({ matchId: m.id, map: "", date: "", side, players: m.players.filter((p) => p.team === side) }))
      )
    )[0];
    if (!main) return null;
    const core = main.core.map((p) => p.steamId);
    const frags = (steamId: string) => matches.reduce((n, m) => n + (m.players.find((p) => p.steamId === steamId)?.kills ?? 0), 0);
    return {
      side: (m) => rivalSideInMatch(m.players, core),
      name: lineupName(main.core.map((p) => ({ name: p.name, kills: frags(p.steamId) }))),
    };
  });

  const rivals = teams.flatMap((t) => t.rivals);
  const players = new Map<string, HeatPlayer>();
  const matches = rows.map((m): HeatMatch => {
    for (const p of m.players) {
      // Newest match first: its nickname stays.
      const known = players.get(p.steamId) ?? { id: p.steamId, name: p.name, team: {} };
      known.team[m.id] = p.team;
      players.set(p.steamId, known);
    }
    const side = focus.side[m.id];
    const lineup = (s: Side) => m.players.filter((p) => p.team === s);
    const saved = side && rivals.find((r) => rivalSideInMatch(m.players, r.steamIds) === (side === "CT" ? "T" : "CT"));
    return {
      id: m.id,
      map: m.map,
      date: m.date.toISOString(),
      score: ownScore(side ?? "CT", m.scoreCT, m.scoreT),
      rival: side ? (saved?.name ?? lineupName(lineup(side === "CT" ? "T" : "CT"))) : `${lineupName(lineup("CT"))} – ${lineupName(lineup("T"))}`,
      side,
    };
  });
  return { matches, players: [...players.values()], focus: { mode: focus.mode, names: focus.names } };
}

/** Everything the viewer may put on one map's screen; null when they have no match there. */
export async function mapScope(prisma: PrismaClient, userId: string, map: string): Promise<HeatScope | null> {
  const teams = await viewerTeams(prisma, userId);
  const ids = (await readableMatchIds(prisma, userId, teams, map)).slice(0, MAP_MATCH_LIMIT);
  return ids.length > 0 ? heatScope(prisma, userId, ids, teams) : null;
}

/** How many matches "Last n" on this map would show, 0 when that is no more than this match. */
export async function recentMatches(prisma: PrismaClient, userId: string, map: string, matchId: string): Promise<number> {
  const usable = (await mapScope(prisma, userId, map))?.matches.filter((m) => m.side !== null) ?? [];
  return usable.some((m) => m.id !== matchId) ? Math.min(usable.length, DEFAULT_MATCHES) : 0;
}

/** Every match with a heatmap for the viewer (the list screen). */
export async function allHeatMatches(prisma: PrismaClient, userId: string): Promise<HeatMatch[]> {
  const teams = await viewerTeams(prisma, userId);
  const ids = await readableMatchIds(prisma, userId, teams);
  return ids.length > 0 ? (await heatScope(prisma, userId, ids, teams)).matches : [];
}

/** The ids among `wanted` that the viewer may read on `map` (own matches and their teams'). */
export async function readableOnMap(prisma: PrismaClient, userId: string, map: string, wanted: string[]): Promise<string[]> {
  const allowed = await readableMatchIds(prisma, userId, await viewerTeams(prisma, userId), map);
  const asked = new Set(wanted);
  return allowed.filter((id) => asked.has(id)).slice(0, MAP_MATCH_LIMIT);
}

/** Every kill of the matches (one map), with the positions named the way the viewer's team names them. */
export async function loadHeatEvents(prisma: PrismaClient, userId: string, map: string, matchIds: string[]): Promise<HeatEvent[]> {
  const teamId = await positionsTeamId(prisma, userId);
  const [{ zones }, base, matches] = await Promise.all([
    loadMapLanes(prisma, map, teamId),
    getPlaceLookup(prisma, map),
    prisma.match.findMany({
      where: { id: { in: matchIds } },
      orderBy: { date: "desc" },
      select: {
        id: true,
        tickRate: true,
        players: { select: { steamId: true, team: true } },
        rounds: {
          orderBy: { number: "asc" },
          select: {
            number: true,
            winner: true,
            ctScore: true,
            tScore: true,
            kills: {
              orderBy: { tick: "asc" },
              select: {
                tick: true,
                attackerSteamId: true,
                victimSteamId: true,
                weapon: true,
                headshot: true,
                attackerPosX: true,
                attackerPosY: true,
                attackerPosZ: true,
                victimPosX: true,
                victimPosY: true,
                victimPosZ: true,
              },
            },
          },
        },
      },
    }),
  ]);
  const zoned = withZones(zones, base, map);
  const key = lanesKey(map, teamId);
  const placeOf = (p: { x: number; y: number; z: number }) => {
    const name = zoned(p);
    return name && shortPlace(key, name);
  };
  return matches.flatMap((m) =>
    heatEvents({
      match: m.id,
      kills: m.rounds.flatMap((r) => r.kills.map((k) => ({ ...k, round: r.number }))),
      teamOf: new Map(m.players.map((p) => [p.steamId, p.team])),
      sideAt: createSideResolver(m.rounds),
      placeOf,
      tradeTicks: TRADE_WINDOW_S * m.tickRate,
    })
  );
}

/** What the positions are drawn from: callout samples per 2D cell and floor, and the drawn zones. */
export interface ZoneShapes {
  cellSize: number;
  cells: Array<{ x: number; y: number; place: string; count: number; level: string }>;
  places: Array<{ raw: string; short: string }>;
  zones: Zone[];
  /** Part of the map per position name, null when they can't be told. */
  regions: Record<string, Region> | null;
}

export async function loadZoneShapes(prisma: PrismaClient, userId: string, map: string): Promise<ZoneShapes> {
  const teamId = await positionsTeamId(prisma, userId);
  const [{ lanes, zones }, rows] = await Promise.all([
    loadMapLanes(prisma, map, teamId),
    prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true } }),
  ]);
  const below = MAP_CONFIGS[map]?.lower?.below;
  const key = lanesKey(map, teamId);
  // One name per 2D cell and floor, the most sampled one: the same picture as /callouts.
  const best = new Map<string, ZoneShapes["cells"][number]>();
  for (const r of rows) {
    const level = below == null ? "" : onZoneLevel("lower", (r.cz + 0.5) * PLACE_CELL, below) ? "lower" : "upper";
    const at = `${r.cx}|${r.cy}|${level}`;
    if (r.count > (best.get(at)?.count ?? 0))
      best.set(at, { x: (r.cx + 0.5) * PLACE_CELL, y: (r.cy + 0.5) * PLACE_CELL, place: r.place, count: r.count, level });
  }
  const cells = [...best.values()];
  const places = [...new Set(cells.map((c) => c.place))].map((raw) => ({ raw, short: shortPlace(key, humanizePlace(raw)) }));

  // Every callout and drawn zone under the name the duels carry.
  const lane = (site: "A" | "B", callout: string) => lanes?.lanes[site].find((l) => l.places.includes(placeKey(callout)))?.name ?? null;
  const sums = new Map<string, { x: number; y: number; z: number; n: number }>();
  for (const r of rows) {
    const s = sums.get(r.place) ?? { x: 0, y: 0, z: 0, n: 0 };
    sums.set(r.place, s);
    s.x += (r.cx + 0.5) * PLACE_CELL * r.count;
    s.y += (r.cy + 0.5) * PLACE_CELL * r.count;
    s.z += (r.cz + 0.5) * PLACE_CELL * r.count;
    s.n += r.count;
  }
  const callouts = [...sums].map(([raw, s]): RegionPlace => {
    const callout = humanizePlace(raw);
    return {
      name: shortPlace(key, callout),
      callout,
      ctSpot: ctSpotOf(key, callout),
      laneA: lane("A", callout),
      laneB: lane("B", callout),
      at: { x: s.x / s.n, y: s.y / s.n, z: s.z / s.n },
    };
  });
  const drawn = zones.map((z): RegionPlace => {
    const middle = (axis: 0 | 1) => z.points.reduce((n, p) => n + p[axis], 0) / z.points.length;
    return { name: shortPlace(key, z.name), ctSpot: z.ctSpot, laneA: z.laneA, laneB: z.laneB, at: { x: middle(0), y: middle(1), z: 0 } };
  });
  const regions = placeRegions([...callouts, ...drawn], siteCentresFromCells(rows));
  return { cellSize: PLACE_CELL, cells, places, zones, regions };
}
