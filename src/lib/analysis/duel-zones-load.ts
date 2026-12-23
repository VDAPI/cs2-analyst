/**
 * DB side of /heatmaps: which matches a viewer may open there, whose side is
 * whose, the kills as events, and the shapes the positions are drawn from.
 * Rules live in the pure `duel-zones.ts`.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { ownScore } from "@/lib/match-score";
import { detectTeams } from "@/lib/team/detect";
import { getTeamContext, uniqueDemos, type MatchHead } from "@/lib/team/load";
import { ctSpotOf, lanesKey, placeKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { rivalSideInMatch, teamSideInMatch } from "@/lib/team/roster";
import { defaultLineup, lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { insidePolygon, onZoneLevel, withZones, type Zone } from "@/lib/team/zones";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { createSideResolver } from "@/lib/utils/sideSplit";
import { DEFAULT_MATCHES, heatEvents, type HeatEvent, type Region, type Side } from "./duel-zones";
import { lastMatches, resolveFocus, type Focus, type LineupMatch } from "./duel-zones-focus";
import { placeRegions, type RegionPlace } from "./duel-zones-regions";
import { getPlaceLookup } from "./persist-utility";
import { humanizePlace, PLACE_CELL } from "./places";
import { siteCentresFromCells } from "./sites";
import { TRADE_WINDOW_S } from "./tactics";

/** Newest matches offered on a map. */
const MAP_MATCH_LIMIT = 100;
/** Newest library rows looked at for the screens, and per step for the "Last n" count. */
const MAX_SCAN = 1000;
const RECENT_PAGE = 2 * DEFAULT_MATCHES;

export interface HeatMatch {
  id: string;
  map: string;
  date: string;
  /** The followed lineup's score first; the winners first when nobody is followed. */
  score: [number, number];
  /** Saved rival's name, else the other lineup's best fragger "+4". */
  rival: string;
  /** End-of-match side of the followed lineup, null when it did not play. */
  side: Side | null;
}

/** A row of a list of matches to open. */
export interface ListedMatch extends HeatMatch {
  /** From the viewer's own library, not a teammate's upload. */
  own: boolean;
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

/** Who is looking: their teams and which side is "ours". Loaded once per request. */
export interface HeatViewer {
  userId: string;
  teams: Teams;
  sideOf: Awaited<ReturnType<typeof loadViewerSide>>;
}

export async function loadViewer(prisma: PrismaClient, userId: string): Promise<HeatViewer> {
  const [teams, sideOf] = await Promise.all([viewerTeams(prisma, userId), loadViewerSide(prisma, userId)]);
  return { userId, teams, sideOf };
}

/** The viewer's own matches and those their teams played, newest first, `skip`/`take` of the libraries' rows. */
async function readableRows(prisma: PrismaClient, { userId, teams }: Omit<HeatViewer, "sideOf">, map: string | null, take = MAX_SCAN, skip = 0) {
  const rows = await prisma.match.findMany({
    where: {
      ...(map && { map }),
      OR: [
        { upload: { kind: "PLAYER", userId, deletedAt: null } },
        ...teams.map(({ ctx }): Prisma.MatchWhereInput => ({
          upload: { userId: { in: ctx.memberUserIds }, deletedAt: null, pro: false, status: "COMPLETED" },
          players: { some: { steamId: { in: ctx.roster } } },
        })),
      ],
    },
    select: { ...MATCH_SELECT, upload: { select: { userId: true, kind: true } } },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    skip,
    take,
  });
  return {
    end: rows.length < take,
    // A teammate's library is private apart from the team's own matches.
    readable: rows.flatMap(({ upload, ...m }) => {
      const own = upload?.userId === userId && upload.kind === "PLAYER";
      return own || teams.some((t) => teamSideInMatch(m.players, t.ctx.roster)) ? [{ ...m, own }] : [];
    }),
  };
}

/** One row per demo, the viewer's copy when there is one, newest first. */
const oncePerDemo = <M extends MatchHead & { own: boolean }>(rows: M[]) =>
  uniqueDemos([...rows].sort((a, b) => Number(b.own) - Number(a.own))).sort((a, b) => b.date.getTime() - a.date.getTime());

const readableMatches = async (prisma: PrismaClient, viewer: Omit<HeatViewer, "sideOf">, map: string | null) =>
  oncePerDemo((await readableRows(prisma, viewer, map)).readable);

async function readableMatchIds(prisma: PrismaClient, viewer: Omit<HeatViewer, "sideOf">, map: string | null): Promise<string[]> {
  return (await readableMatches(prisma, viewer, map)).map((m) => m.id);
}

/** Whose side each match is seen from. */
function followed<M extends LineupMatch>(rows: M[], { sideOf }: Pick<HeatViewer, "sideOf">): Focus {
  return resolveFocus(rows, (m) => sideOf(m.players), (matches) => {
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
}

/** Matches with the side of the lineup the screen follows; `ids` must already be readable by the viewer. */
export async function heatScope(prisma: PrismaClient, viewer: HeatViewer, ids: string[]): Promise<HeatScope> {
  return scopeOf(await prisma.match.findMany({ where: { id: { in: ids } }, select: MATCH_SELECT, orderBy: { date: "desc" } }), viewer);
}

/** The same for rows already read, newest first. */
function scopeOf(rows: Prisma.MatchGetPayload<{ select: typeof MATCH_SELECT }>[], viewer: HeatViewer, focus: Focus = followed(rows, viewer)): HeatScope {
  const { teams } = viewer;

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
    const first = side ?? defaultLineup(m);
    const name = (s: Side) => lineupName(m.players.filter((p) => p.team === s));
    const second = first === "CT" ? "T" : "CT";
    const saved = side && rivals.find((r) => rivalSideInMatch(m.players, r.steamIds) === second);
    return {
      id: m.id,
      map: m.map,
      date: m.date.toISOString(),
      score: ownScore(first, m.scoreCT, m.scoreT),
      rival: side ? (saved?.name ?? name(second)) : `${name(first)} – ${name(second)}`,
      side,
    };
  });
  return { matches, players: [...players.values()], focus: { mode: focus.mode, names: focus.names } };
}

/** Everything the viewer may put on one map's screen; null when they have no match there. */
export async function mapScope(prisma: PrismaClient, userId: string, map: string): Promise<HeatScope | null> {
  const viewer = await loadViewer(prisma, userId);
  const ids = (await readableMatchIds(prisma, viewer, map)).slice(0, MAP_MATCH_LIMIT);
  return ids.length > 0 ? heatScope(prisma, viewer, ids) : null;
}

/**
 * How many matches "Last n" on this map would show, 0 when that is no more
 * than this match, and whether they are ours. Reads only as many of the newest
 * ones as the answer needs.
 */
export async function recentMatches(prisma: PrismaClient, viewer: HeatViewer, map: string, matchId: string): Promise<{ n: number; ours: boolean }> {
  const rows: Awaited<ReturnType<typeof readableRows>>["readable"] = [];
  for (let page = 0; ; page++) {
    const { readable, end } = await readableRows(prisma, viewer, map, RECENT_PAGE, page * RECENT_PAGE);
    rows.push(...readable);
    const newest = oncePerDemo(rows).slice(0, MAP_MATCH_LIMIT);
    const n = lastMatches(newest, viewer.sideOf, matchId);
    if (n === DEFAULT_MATCHES) return { n, ours: true };
    if (end || newest.length === MAP_MATCH_LIMIT) {
      // None of ours on this map: the most frequent lineup is followed, which takes all of them to tell.
      const { mode, side } = followed(newest, viewer);
      return mode === "ours" ? { n, ours: true } : { n: lastMatches(newest, (_, id) => side[id], matchId), ours: false };
    }
  }
}

/** Every match the viewer may open in a tool (the list screens); `ownOnly` leaves out teammates' uploads. */
export async function allHeatMatches(prisma: PrismaClient, userId: string, { ownOnly = false } = {}): Promise<ListedMatch[]> {
  const viewer = await loadViewer(prisma, userId);
  const rows = await readableMatches(prisma, ownOnly ? { userId, teams: [] } : viewer, null);
  // Nobody known to be "us" in a match = no win or loss there, not the most frequent lineup's.
  const side = Object.fromEntries(rows.map((m) => [m.id, viewer.sideOf(m.players)]));
  return scopeOf(rows, viewer, { mode: "ours", side, names: null }).matches.map((m, i) => ({ ...m, own: rows[i].own }));
}

/** The ids among `wanted` that the viewer may read on `map` (own matches and their teams'). */
export async function readableOnMap(prisma: PrismaClient, userId: string, map: string, wanted: string[]): Promise<string[]> {
  const allowed = await readableMatchIds(prisma, { userId, teams: await viewerTeams(prisma, userId) }, map);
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
  /** Middle of every position: its label's place when another floor or a neighbour covers all of its area. */
  spots: Record<string, { x: number; y: number; z: number }>;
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
    const under = new Map<string, number>();
    for (const r of rows)
      if (onZoneLevel(z.level, (r.cz + 0.5) * PLACE_CELL, below) && insidePolygon((r.cx + 0.5) * PLACE_CELL, (r.cy + 0.5) * PLACE_CELL, z.points))
        under.set(r.place, (under.get(r.place) ?? 0) + r.count);
    const over = [...under].sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      name: shortPlace(key, z.name),
      over: over && humanizePlace(over),
      ctSpot: z.ctSpot,
      laneA: z.laneA,
      laneB: z.laneB,
      at: { x: middle(0), y: middle(1), z: z.level === "lower" && below != null ? below - 1 : 0 },
    };
  });
  const positions = [...callouts, ...drawn];
  return {
    cellSize: PLACE_CELL,
    cells,
    places,
    zones,
    spots: Object.fromEntries(positions.map((p) => [p.name, p.at])),
    regions: placeRegions(positions, siteCentresFromCells(rows), map),
  };
}
