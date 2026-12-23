/**
 * Anti-strat reports from the DB: one roster on one map, over a rival's
 * matches, the team's own matches or a user's team-analysis demos, and the
 * breakdown of a single match. Every screen of the team section reads the
 * same analysis with the same position names: the zones drawn on /callouts
 * (the team's own on top), then the demo's callouts.
 *
 * Reports are kept in AnalysisCache under a key of everything they were
 * computed from, so a new demo or a zone edit misses the cache by itself.
 */
import { createHash } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { placeLookup } from "@/lib/analysis/places";
import { ANTISTRAT_VERSION, analyzeRival, type AntiStratMapContext, type AntiStratMatch, type AntiStratReport } from "./antistrat";
import { bombsiteCentres, findRivalMatches, findTeamMatches, loadAntiStratMatch, teamDemoHeads, type MatchHead, type TeamContext } from "./load";
import { landingPlace } from "./landing";
import { ctSpotOf, ctZoneOf, lanesKey, sideOfPlace } from "./map-lanes";
import { loadMapLanes } from "./map-lanes-load";
import { rivalSideInMatch, type FinalSide } from "./roster";
import { withZones } from "./zones";

/** Newest matches one map's report reads. */
export const MAP_MATCH_LIMIT = 40;
/** Cached reports older than this are dropped when a new one is stored. */
const CACHE_DAYS = 30;
/** Matches decoded at once: a match's RoundTicks are tens of MB in memory. */
const LOAD_AT_ONCE = 4;

type Head = MatchHead & { rivalSide: FinalSide };

/** Position names, CT spots and bombsites of a map as a team sees them; registers the map's lanes for the text helpers. */
export async function mapContext(prisma: PrismaClient, map: string, teamId?: string): Promise<AntiStratMapContext> {
  const [sites, cells, { lanes, zones }] = await Promise.all([
    bombsiteCentres(prisma, map),
    prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true } }),
    loadMapLanes(prisma, map, teamId),
  ]);
  const scope = lanesKey(map, teamId);
  const base = placeLookup(cells);
  const place = withZones(zones, base, map);
  return {
    sites,
    place,
    demoPlace: base,
    landing: landingPlace(map, place, cells),
    ...(lanes?.ctSpots.length
      ? {
          ctSpot: (name, level) => ctSpotOf(scope, name, level),
          ctSide: (name, level) => ctZoneOf(scope, name, level)?.side ?? null,
          side: (name, level) => sideOfPlace(scope, name, level),
        }
      : {}),
  };
}

/** Changes whenever a zone or callout of the map does. */
async function namesStamp(prisma: PrismaClient, map: string, teamId?: string): Promise<string> {
  const pick = { _max: { updatedAt: true }, _count: true } as const;
  const rows = await Promise.all([
    prisma.mapZone.aggregate({ where: { map }, ...pick }),
    prisma.mapCallout.aggregate({ where: { map }, ...pick }),
    ...(teamId ? [prisma.teamMapZone.aggregate({ where: { map, teamId }, ...pick })] : []),
  ]);
  return rows.map((r) => `${r._count}:${r._max.updatedAt?.toISOString() ?? ""}`).join(",");
}

async function loadAll(prisma: PrismaClient, heads: Head[]): Promise<AntiStratMatch[]> {
  const out: AntiStratMatch[] = [];
  for (let i = 0; i < heads.length; i += LOAD_AT_ONCE) {
    const part = await Promise.all(heads.slice(i, i + LOAD_AT_ONCE).map((h) => loadAntiStratMatch(prisma, h)));
    for (const m of part) if (m) out.push(m);
  }
  return out;
}

/** The analysis of `roster` over `heads` (one map), from the cache when nothing changed. */
async function mapReport(prisma: PrismaClient, roster: string[], map: string, heads: Head[], teamId?: string): Promise<AntiStratReport | null> {
  const used = heads.slice(0, MAP_MATCH_LIMIT);
  if (used.length === 0) return null;
  const scope = lanesKey(map, teamId);
  const key = createHash("sha256")
    .update(
      [
        `team-map:v${ANTISTRAT_VERSION}`,
        map,
        teamId ?? "",
        [...roster].sort().join(","),
        used.map((h) => `${h.id}:${h.rivalSide}`).sort().join(","),
        await namesStamp(prisma, map, teamId),
      ].join("|")
    )
    .digest("hex");
  const hit = await prisma.analysisCache.findUnique({ where: { key } });
  if (hit) {
    await loadMapLanes(prisma, map, teamId);
    return { ...(hit.value as unknown as AntiStratReport), lanesKey: scope };
  }

  const [loaded, ctx] = await Promise.all([loadAll(prisma, used), mapContext(prisma, map, teamId)]);
  if (loaded.length === 0) return null;
  const report = analyzeRival({ rival: roster, matches: loaded, maps: { [map]: ctx } });
  await prisma.analysisCache
    .upsert({ where: { key }, create: { key, value: report as unknown as Prisma.InputJsonValue }, update: {} })
    .then(() => prisma.analysisCache.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - CACHE_DAYS * 86_400_000) } } }))
    .catch((err) => console.error("[team] analysis cache write failed", err));
  return { ...report, lanesKey: scope };
}

export interface MapCount {
  map: string;
  matches: number;
}

/** Maps of a list of matches, most played first. */
export function mapCounts(heads: Array<{ map: string }>): MapCount[] {
  const count = new Map<string, number>();
  for (const h of heads) count.set(h.map, (count.get(h.map) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([map, matches]) => ({ map, matches }));
}

export interface MapReport {
  maps: MapCount[];
  /** The map shown: the asked one when played, else the most played. */
  map: string | null;
  report: AntiStratReport | null;
}

async function pickMap(prisma: PrismaClient, roster: string[], heads: Head[], map: string | undefined, teamId: string): Promise<MapReport> {
  const maps = mapCounts(heads);
  const shown = maps.find((m) => m.map === map)?.map ?? maps[0]?.map ?? null;
  const report = shown ? await mapReport(prisma, roster, shown, heads.filter((h) => h.map === shown), teamId) : null;
  return { maps, map: shown, report };
}

/** A rival on one map, from every demo of them in the members' libraries. */
export async function getRivalMapReport(
  prisma: PrismaClient,
  ctx: Pick<TeamContext, "team" | "memberUserIds">,
  rival: { steamIds: string[] },
  map?: string
): Promise<MapReport> {
  const heads = await findRivalMatches(prisma, ctx.memberUserIds, rival.steamIds);
  return pickMap(prisma, rival.steamIds, heads, map, ctx.team.id);
}

/** The team itself on one map; `limit` = matches the team's plan shows. */
export async function getOwnMapReport(
  prisma: PrismaClient,
  ctx: Pick<TeamContext, "team" | "roster" | "memberUserIds">,
  map?: string,
  limit?: number
): Promise<MapReport> {
  const heads = (await findTeamMatches(prisma, ctx, limit)).map((m) => ({ ...m, rivalSide: m.teamSide }));
  return pickMap(prisma, ctx.roster, heads, map, ctx.team.id);
}

/**
 * `roster` on one map over the user's team-analysis demos (optionally only in
 * `folderIds`; ≥ 3 roster players together).
 */
export async function getTeamMapReport(
  prisma: PrismaClient,
  userId: string,
  roster: string[],
  map: string,
  folderIds?: string[],
  teamId?: string
): Promise<AntiStratReport | null> {
  const heads = (await teamDemoHeads(prisma, userId, folderIds))
    .filter((m) => m.map === map)
    .flatMap((m) => {
      const rivalSide = rivalSideInMatch(m.players, roster);
      return rivalSide ? [{ ...m, rivalSide }] : [];
    });
  return mapReport(prisma, roster, map, heads, teamId);
}

/**
 * One match, the five who finished on `side`, round by round. The caller has
 * already checked access.
 */
export async function getMatchTeamReport(prisma: PrismaClient, matchId: string, side: FinalSide, teamId?: string): Promise<AntiStratReport | null> {
  const head = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true, players: { select: { steamId: true, team: true } } },
  });
  if (!head) return null;
  const roster = head.players.filter((p) => p.team === side).map((p) => p.steamId);
  if (roster.length === 0) return null;
  return mapReport(prisma, roster, head.map, [{ ...head, rivalSide: side }], teamId);
}
