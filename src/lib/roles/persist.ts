/**
 * Roles from the DB (S24). Roles and role profiles live on NormSample rows
 * (one per match, player and side, built by the norms pipeline), so every
 * analysed match has them once its samples are current; a report on a match
 * with older samples rebuilds them first.
 */
import type { PrismaClient } from "@prisma/client";
import { placeLookup } from "@/lib/analysis/places";
import { computeAndPersistNormSamples, NORMS_STAMP } from "@/lib/norms/persist";
import {
  isRolePool,
  MIN_NORM_N,
  parseRankBucket,
  PREMIER_BUCKET,
  rankBucket,
  rolePool,
  type NormSide,
  type SampleMetrics,
} from "@/lib/norms/norms";
import type { Role, SideProfile } from "./roles";
import { asProfile, asRole } from "./view";
import type { MatchProfile } from "./vs-pro";

export interface RoleSample {
  matchId: string;
  map: string;
  side: NormSide;
  role: Role | null;
  profile: SideProfile | null;
  metrics: SampleMetrics;
}

const SELECT = { matchId: true, map: true, side: true, role: true, profile: true, metrics: true } as const;

function toSample(r: { matchId: string; map: string; side: string; role: string | null; profile: unknown; metrics: unknown }): RoleSample {
  return {
    matchId: r.matchId,
    map: r.map,
    side: r.side as NormSide,
    role: asRole(r.role),
    profile: asProfile(r.profile),
    metrics: (r.metrics ?? {}) as SampleMetrics,
  };
}

/**
 * One player's role samples of a match ("all", "CT", "T"), rebuilding the
 * match's samples first when they are missing or from an older NORMS_STAMP.
 * Empty when the match has nothing to analyse.
 */
export async function loadMatchRole(
  prisma: PrismaClient,
  matchId: string,
  steamId: string
): Promise<Partial<Record<NormSide, RoleSample>>> {
  const read = () =>
    prisma.normSample.findMany({ where: { matchId, steamId, version: NORMS_STAMP }, select: SELECT });
  let rows = await read();
  if (rows.length === 0) {
    const current = await prisma.normSample.count({ where: { matchId, version: NORMS_STAMP } });
    if (current === 0) {
      try {
        await computeAndPersistNormSamples(prisma, matchId);
        rows = await read();
      } catch (err) {
        console.error("[roles] samples unavailable:", err);
      }
    }
  }
  const out: Partial<Record<NormSide, RoleSample>> = {};
  for (const r of rows) out[r.side as NormSide] = toSample(r);
  return out;
}

// ─── Read once a minute ──────────────────────────────────

const POOL_TTL_MS = 60_000;
const poolCache = new Map<string, { at: number; value: Promise<unknown> }>();

/** Pool-wide reads (the same for every viewer) are kept for a minute, like the norm table; a failed one isn't kept. */
function onceAMinute<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = poolCache.get(key);
  if (hit && Date.now() - hit.at < POOL_TTL_MS) return hit.value as Promise<T>;
  if (poolCache.size > 200) poolCache.clear();
  const value = load();
  poolCache.set(key, { at: Date.now(), value });
  value.catch(() => poolCache.delete(key));
  return value;
}

// ─── One demo counts once ────────────────────────────────

const DEMO = { select: { map: true, totalTicks: true, scoreCT: true, scoreT: true } } as const;

/**
 * Rows of the first upload of each demo a player was in: two teammates often
 * upload the same one, and the norms (norms/persist.ts, same fingerprint)
 * count it once, so the samples next to them must too.
 */
function oncePerDemo<T extends { matchId: string; steamId: string; match: { map: string; totalTicks: number; scoreCT: number; scoreT: number } }>(rows: T[]): T[] {
  const first = new Map<string, string>();
  return rows.filter(({ matchId, steamId, match: m }) => {
    const key = `${m.map}|${m.totalTicks}|${m.scoreCT}|${m.scoreT}|${steamId}`;
    if (!first.has(key)) first.set(key, matchId);
    return first.get(key) === matchId;
  });
}

export interface ProPlayer {
  steamId: string;
  name: string;
  matches: number;
  /** Match roles, most common first. */
  roles: Role[];
  /** Maps, most played first. */
  maps: string[];
}

export interface ProPool {
  /** Every player with current samples, most matches first. */
  players: ProPlayer[];
  /** Pro demos behind the norms. */
  demos: number;
}

/** Who is in the pro pool and on how many demos, kept for a minute. */
export const proPool = (prisma: PrismaClient): Promise<ProPool> => onceAMinute("pros", () => readProPool(prisma));

async function readProPool(prisma: PrismaClient): Promise<ProPool> {
  const rows = oncePerDemo(
    await prisma.normSample.findMany({
      where: { pro: true, side: "all", version: NORMS_STAMP },
      select: { matchId: true, steamId: true, map: true, role: true, match: DEMO },
      take: 5000,
    })
  );
  const demos = new Set(rows.map((r) => r.matchId)).size;
  if (demos === 0) return { players: [], demos };
  const names = await prisma.matchPlayer.findMany({
    where: { matchId: { in: [...new Set(rows.map((r) => r.matchId))] }, steamId: { in: [...new Set(rows.map((r) => r.steamId))] } },
    select: { steamId: true, name: true },
  });
  const nameOf = new Map(names.map((n) => [n.steamId, n.name]));
  const by = new Map<string, { matches: Set<string>; roles: Map<Role, number>; maps: Map<string, number> }>();
  for (const r of rows) {
    const p = by.get(r.steamId) ?? { matches: new Set<string>(), roles: new Map<Role, number>(), maps: new Map<string, number>() };
    p.matches.add(r.matchId);
    p.maps.set(r.map, (p.maps.get(r.map) ?? 0) + 1);
    const role = asRole(r.role);
    if (role) p.roles.set(role, (p.roles.get(role) ?? 0) + 1);
    by.set(r.steamId, p);
  }
  const players = [...by]
    .map(([steamId, p]) => ({
      steamId,
      name: nameOf.get(steamId) ?? steamId,
      matches: p.matches.size,
      roles: [...p.roles].sort((a, b) => b[1] - a[1]).map(([role]) => role),
      maps: [...p.maps].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([map]) => map),
    }))
    .sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));
  return { players, demos };
}

/** Maps and rank pools that have norms, for the filters; kept for a minute. */
export const normIndex = (prisma: PrismaClient): Promise<{ maps: string[]; ranks: string[] }> =>
  onceAMinute("norm-index", async () => {
    const rows = await prisma.metricNorm.groupBy({ by: ["map", "pool"] });
    return {
      maps: [...new Set(rows.map((r) => r.map))].filter((m) => m !== "all"),
      ranks: [...new Set(rows.map((r) => r.pool))].filter((p) => p !== "pro" && p !== "all" && !isRolePool(p)),
    };
  });

/** MatchPlayer filter of a rank pool, null for "all". */
function rankWhere(pool: string) {
  const rank = parseRankBucket(pool);
  if (!rank) return null;
  const top = rank.type === "premier" && rankBucket("premier", rank.value + PREMIER_BUCKET) === pool;
  return {
    rankType: rank.type,
    rankValue: rank.type === "premier" ? { gte: rank.value, ...(top ? {} : { lt: rank.value + PREMIER_BUCKET }) } : rank.value,
  };
}

/** A pro's samples on one side (and map, unless "all"), newest first. */
export async function proSamples(
  prisma: PrismaClient,
  { steamId, side, map }: { steamId: string; side: NormSide; map: string }
): Promise<RoleSample[]> {
  const rows = await prisma.normSample.findMany({
    where: { steamId, side, pro: true, version: NORMS_STAMP, ...(map !== "all" ? { map } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { ...SELECT, steamId: true, match: DEMO },
  });
  return oncePerDemo(rows).map(toSample);
}

/** The player's own samples on one side (and map) from their latest analysed matches. */
export async function playerSamples(
  prisma: PrismaClient,
  { userId, steamId, side, map, take = 10 }: { userId: string; steamId: string; side: NormSide; map: string; take?: number }
): Promise<RoleSample[]> {
  const rows = await prisma.normSample.findMany({
    where: {
      steamId,
      side,
      pro: false,
      version: NORMS_STAMP,
      match: { upload: { kind: "PLAYER", userId, deletedAt: null }, ...(map !== "all" ? { map } : {}) },
    },
    orderBy: { match: { date: "desc" } },
    take,
    select: SELECT,
  });
  return rows.map(toSample);
}

/** Newest player-matches read for a pool's profiles. */
const PROFILE_POOL = 300;

export interface PoolProfiles {
  profiles: MatchProfile[];
  /** The map they come from, "all" when the asked map had too few. */
  map: string;
}

/**
 * Side profiles (timing, spacing, spots) of a norm pool: "pro", "pro/<role>",
 * a rank bucket or "all" (every player). The asked map first, then every map;
 * null when neither has MIN_NORM_N player-matches. Kept for a minute, like
 * the norm table.
 */
export const poolProfiles = (
  prisma: PrismaClient,
  { pool, side, map }: { pool: string; side: NormSide; map: string }
): Promise<PoolProfiles | null> =>
  onceAMinute(`profiles|${pool}|${side}|${map}`, async () => {
    for (const on of map === "all" ? ["all"] : [map, "all"]) {
      const profiles = await readPoolProfiles(prisma, pool, side, on);
      if (new Set(profiles.map((p) => p.match)).size >= MIN_NORM_N) return { profiles, map: on };
    }
    return null;
  });

async function readPoolProfiles(prisma: PrismaClient, pool: string, side: NormSide, map: string): Promise<MatchProfile[]> {
  const pro = pool === "pro" || isRolePool(pool);
  const role = isRolePool(pool) ? pool.slice(rolePool("").length) : null;
  const rank = rankWhere(pool);
  const base = { pro, version: NORMS_STAMP, ...(map !== "all" ? { map } : {}) };
  const pairKey = (r: { matchId: string; steamId: string }) => `${r.matchId}:${r.steamId}`;

  // The match role (both sides) and the rank live outside the side rows: find those player-matches first.
  let pairs: Array<{ matchId: string; steamId: string }> | null = null;
  if (role && side === "all") {
    pairs = await prisma.normSample.findMany({
      where: { ...base, side: "all", role },
      select: { matchId: true, steamId: true },
      orderBy: { createdAt: "desc" },
      take: PROFILE_POOL,
    });
  } else if (rank) {
    pairs = await prisma.matchPlayer.findMany({
      where: {
        ...rank,
        match: { normSamples: { some: base } },
      },
      select: { matchId: true, steamId: true },
      orderBy: { match: { date: "desc" } },
      take: PROFILE_POOL,
    });
  }
  if (pairs?.length === 0) return [];
  const wanted = pairs ? new Set(pairs.map(pairKey)) : null;

  const rows = await prisma.normSample.findMany({
    where: {
      ...base,
      side: side === "all" ? { in: ["CT", "T"] } : side,
      ...(role && side !== "all" ? { role } : {}),
      ...(pairs
        ? { matchId: { in: [...new Set(pairs.map((p) => p.matchId))] }, steamId: { in: [...new Set(pairs.map((p) => p.steamId))] } }
        : {}),
    },
    select: { matchId: true, steamId: true, profile: true, match: DEMO },
    orderBy: { createdAt: "desc" },
    take: side === "all" ? PROFILE_POOL * 2 : PROFILE_POOL,
  });
  const profiles: MatchProfile[] = [];
  for (const r of oncePerDemo(rows)) {
    const profile = asProfile(r.profile);
    if (!profile || (wanted && !wanted.has(pairKey(r)))) continue;
    profiles.push({ match: pairKey(r), profile });
  }
  return profiles;
}

/** Maps with samples of this player's own matches, most played first. */
export async function playerMaps(prisma: PrismaClient, userId: string, steamId: string): Promise<string[]> {
  const rows = await prisma.normSample.groupBy({
    by: ["map"],
    where: {
      steamId,
      side: "all",
      pro: false,
      version: NORMS_STAMP,
      match: { upload: { kind: "PLAYER", userId, deletedAt: null } },
    },
    _count: true,
  });
  return rows.sort((a, b) => b._count - a._count || a.map.localeCompare(b.map)).map((r) => r.map);
}

/** Callout lookup for a map, or null when no demo of it has named places yet; kept for a minute. */
export const mapPlaceLookup = (prisma: PrismaClient, map: string) =>
  onceAMinute(`places|${map}`, async () => {
    if (map === "all") return null;
    const cells = await prisma.mapPlaceCell.findMany({
      where: { map },
      select: { cx: true, cy: true, cz: true, place: true, count: true },
    });
    return cells.length > 0 ? placeLookup(cells) : null;
  });
