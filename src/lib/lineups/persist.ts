/**
 * Stored lineup groups: every grenade throw of an analysed match belongs to one
 * LineupGroup (the same way of throwing, rules in src/lib/analysis/lineups.ts).
 *
 * - `syncMatchLineups` runs whenever a match's UtilityStats are written. Doing
 *   it again changes nothing: throws keep their group, group ids never change.
 * - Matches analysed before this existed are caught up when their map is read
 *   (`catchUpLineups`, a few at a time), so screens only read.
 * - How often a lineup was thrown is counted from the throws, so a deleted
 *   match takes its own away (the FK cascades).
 * - Lineups never break an analysis or a page: callers use `trySync…`, which logs.
 */
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import {
  canTrain,
  groupCentre,
  LINEUP_MIN_MATCHES,
  LINEUP_MIN_SAMPLES,
  placeThrow,
  START_TOL,
  LAND_TOL,
  typicalThrow,
  type Lineup,
  type ThrowGroup,
} from "@/lib/analysis/lineups";
import { ANALYSIS_TX } from "@/lib/analysis/tx";
import { freezeEndTick, ROUND_CLOCK_S, type GrenadeKind, type Point3, type ThrowTechnique, type UtilityFrame, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
import { effectKey, throwEffects, throwVerdict } from "@/lib/analysis/utility-verdict";
import { GRENADE_WEAPONS } from "@/lib/parsers/grenade-throws";
import { decodeRoundTicksCached } from "@/lib/replay/decode-cache";
import { nearestLegacyGroup } from "./legacy";

/** Bump when grouping, verdicts or the stored columns change: matches are put into groups again. */
const LINEUPS_STAMP = "1";
/** Time one page view or analysis may spend catching up older matches. */
const CATCH_UP_MS = 2500;

interface NewThrow extends UtilityThrow {
  steamId: string;
  speed: number | null;
  clock: number | null;
  verdict: string | null;
}

const throwKey = (t: { steamId: string; throwTick: number; detTick: number }) => `${t.steamId}|${t.throwTick}|${t.detTick}`;

/** The match's throws with what the screen shows of them: speed, round clock, verdict. */
async function loadThrows(prisma: PrismaClient, matchId: string): Promise<{ map: string; throws: NewThrow[] } | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      map: true,
      tickRate: true,
      utility: { select: { steamId: true, throws: true, moments: true } },
      players: { select: { steamId: true, team: true } },
      rounds: {
        select: {
          number: true,
          startTick: true,
          ticks: true,
          grenades: { select: { throwerSteamId: true, tick: true, grenadeType: true, damageDealt: true, playersFlashed: true, duration: true } },
          kills: { select: { attackerSteamId: true, victimSteamId: true, tick: true, weapon: true } },
          shots: { where: { weapon: { in: GRENADE_WEAPONS } }, select: { steamId: true, tick: true, velX: true, velY: true } },
          bombs: { where: { type: "PLANTED" }, select: { tick: true } },
        },
      },
    },
  });
  if (!match || match.utility.length === 0) return null;
  const team = new Map(match.players.map((p) => [p.steamId, p.team]));
  const effects = throwEffects({
    grenades: match.rounds.flatMap((r) => r.grenades.map((g) => ({ ...g, roundNumber: r.number }))),
    utility: match.utility.map((u) => ({ steamId: u.steamId, moments: Array.isArray(u.moments) ? (u.moments as unknown as UtilityMoment[]) : [] })),
    kills: match.rounds.flatMap((r) => r.kills.filter((k) => team.get(k.attackerSteamId) !== team.get(k.victimSteamId)).map((k) => ({ ...k, roundNumber: r.number }))),
    tickRate: match.tickRate,
  });
  const speed = new Map(match.rounds.flatMap((r) => r.shots.map((s) => [`${s.steamId}|${s.tick}`, Math.hypot(s.velX, s.velY)] as const)));
  const round = new Map(
    match.rounds.map((r) => [
      r.number,
      {
        freezeEnd: r.ticks ? freezeEndTick(decodeRoundTicksCached(r.ticks) as UtilityFrame[], r.startTick + 15 * match.tickRate) : null,
        plant: r.bombs.length ? Math.min(...r.bombs.map((b) => b.tick)) : Infinity,
      },
    ])
  );
  const clockAt = (t: UtilityThrow) => {
    const r = round.get(t.roundNumber);
    if (r?.freezeEnd == null || t.throwTick >= r.plant) return null;
    const left = Math.round(ROUND_CLOCK_S - (t.throwTick - r.freezeEnd) / match.tickRate);
    return left >= 0 ? Math.min(ROUND_CLOCK_S, left) : null;
  };
  const seen = new Set<string>();
  const throws = match.utility
    .flatMap((u) => (Array.isArray(u.throws) ? (u.throws as unknown as UtilityThrow[]) : []).map((t) => ({ ...t, steamId: u.steamId })))
    .filter((t) => !seen.has(throwKey(t)) && seen.add(throwKey(t)))
    .sort((a, b) => a.throwTick - b.throwTick || a.steamId.localeCompare(b.steamId))
    .map((t) => ({
      ...t,
      speed: speed.get(`${t.steamId}|${t.throwTick}`) ?? null,
      clock: clockAt(t),
      verdict: throwVerdict(effects.get(effectKey(t.steamId, { roundNumber: t.roundNumber, tick: t.detTick, type: t.type }))),
    }));
  return { map: match.map, throws };
}

/** What the typical throw of a group keeps: LineupGroup.best. */
interface BestThrow {
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  speed: number | null;
}

const bestOf = (g: { best: Prisma.JsonValue | null; x: number; y: number; z: number; pitch: number; yaw: number }): BestThrow =>
  g.best && typeof g.best === "object" && !Array.isArray(g.best)
    ? (g.best as unknown as BestThrow)
    : { x: g.x, y: g.y, z: g.z, pitch: g.pitch, yaw: g.yaw, speed: null };

type Group = ThrowGroup & { id: string; isNew?: boolean };

/** Groups that could take one of the throws, with their throw counts (this match's own left out). */
async function groupsNear(tx: Prisma.TransactionClient, map: string, matchId: string, throws: NewThrow[]): Promise<Group[]> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; type: string; technique: string; x: number; y: number; z: number; pitch: number; yaw: number; landX: number; landY: number; landZ: number; best: Prisma.JsonValue; n: number }>
  >`
    SELECT g."id", g."type", g."technique", g."x", g."y", g."z", g."pitch", g."yaw", g."landX", g."landY", g."landZ", g."best",
           (SELECT COUNT(*)::int FROM "LineupGroupThrow" o WHERE o."groupId" = g."id" AND o."matchId" <> ${matchId}) AS n
    FROM "LineupGroup" g
    WHERE g."map" = ${map} AND EXISTS (
      SELECT 1 FROM unnest(
        ${throws.map((t) => t.type)}::text[], ${throws.map((t) => t.technique)}::text[],
        ${throws.map((t) => t.x)}::float8[], ${throws.map((t) => t.y)}::float8[],
        ${throws.map((t) => t.land.x)}::float8[], ${throws.map((t) => t.land.y)}::float8[]
      ) AS t(ty, te, x, y, lx, ly)
      WHERE t.ty = g."type" AND t.te = g."technique"
        AND abs(t.x - g."x") <= ${2 * START_TOL} AND abs(t.y - g."y") <= ${2 * START_TOL}
        AND abs(t.lx - g."landX") <= ${LAND_TOL} AND abs(t.ly - g."landY") <= ${LAND_TOL}
    )`;
  return rows.map((g) => ({
    id: g.id,
    type: g.type as GrenadeKind,
    technique: g.technique as ThrowTechnique,
    x: g.x,
    y: g.y,
    z: g.z,
    pitch: g.pitch,
    yaw: g.yaw,
    land: { x: g.landX, y: g.landY, z: g.landZ },
    speed: bestOf(g).speed,
    n: Math.max(1, g.n),
  }));
}

/** Put one match's throws into groups. Safe to repeat: an unchanged throw stays where it is. */
export async function syncMatchLineups(prisma: PrismaClient, matchId: string): Promise<number> {
  const loaded = await loadThrows(prisma, matchId);
  if (!loaded) {
    await prisma.match.updateMany({ where: { id: matchId }, data: { lineupsVersion: LINEUPS_STAMP } });
    return 0;
  }
  const { map, throws } = loaded;
  await prisma.$transaction(async (tx) => {
    // One match of a map at a time, or two could open the same group twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lineups:${map}`}))`;
    const before = new Map(
      (await tx.lineupGroupThrow.findMany({ where: { matchId }, select: { steamId: true, throwTick: true, detTick: true, groupId: true, x: true, y: true, landX: true, landY: true } })).map((r) => [throwKey(r), r])
    );
    const groups = throws.length > 0 ? await groupsNear(tx, map, matchId, throws) : [];
    const byId = new Map(groups.map((g) => [g.id, g]));
    const touched = new Set([...before.values()].map((r) => r.groupId));
    const rows = throws.map((t) => {
      const old = before.get(throwKey(t));
      const kept = old && Math.hypot(old.x - t.x, old.y - t.y, old.landX - t.land.x, old.landY - t.land.y) < 1 ? byId.get(old.groupId) : undefined;
      let group = kept && kept.type === t.type && kept.technique === t.technique ? kept : placeThrow(t, groups);
      if (!group) {
        group = { id: randomUUID(), isNew: true, type: t.type, technique: t.technique, x: t.x, y: t.y, z: t.z, pitch: t.pitch, yaw: t.yaw, land: t.land, speed: t.speed, n: 1 };
        groups.push(group);
      } else if (group === kept) {
        group.n++;
      } else {
        // The next throw of this match is measured against the moved middle.
        const w = group.n / (group.n + 1);
        const mix = (a: number, b: number) => a * w + b * (1 - w);
        group.x = mix(group.x, t.x);
        group.y = mix(group.y, t.y);
        group.land = { x: mix(group.land.x, t.land.x), y: mix(group.land.y, t.land.y), z: mix(group.land.z, t.land.z) };
        group.n++;
      }
      touched.add(group.id);
      return {
        groupId: group.id,
        matchId,
        steamId: t.steamId,
        side: t.side,
        roundNumber: t.roundNumber,
        throwTick: t.throwTick,
        detTick: t.detTick,
        clock: t.clock,
        x: t.x,
        y: t.y,
        z: t.z,
        pitch: t.pitch,
        yaw: t.yaw,
        speed: t.speed,
        landX: t.land.x,
        landY: t.land.y,
        landZ: t.land.z,
        verdict: t.verdict,
      };
    });
    await tx.lineupGroup.createMany({
      data: groups.filter((g) => g.isNew).map((g) => ({ id: g.id, map, type: g.type, technique: g.technique, x: g.x, y: g.y, z: g.z, pitch: g.pitch, yaw: g.yaw, landX: g.land.x, landY: g.land.y, landZ: g.land.z })),
    });
    await tx.lineupGroupThrow.deleteMany({ where: { matchId } });
    await tx.lineupGroupThrow.createMany({ data: rows });
    await recentre(tx, [...touched]);
    // Groups left empty by this change or a deleted match, unless somebody marked or saved them.
    await tx.lineupGroup.deleteMany({ where: { map, throws: { none: {} }, mastery: { none: {} }, teamSets: { none: {} } } });
    await tx.match.updateMany({ where: { id: matchId }, data: { lineupsVersion: LINEUPS_STAMP } });
  }, ANALYSIS_TX);
  return throws.length;
}

/** Move groups to the middle of their throws. */
async function recentre(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  const members = await tx.lineupGroupThrow.findMany({
    where: { groupId: { in: ids } },
    select: { groupId: true, x: true, y: true, z: true, pitch: true, yaw: true, speed: true, landX: true, landY: true, landZ: true },
    orderBy: { throwTick: "asc" },
  });
  const by = new Map<string, Array<BestThrow & { land: Point3 }>>();
  for (const { groupId, landX, landY, landZ, ...m } of members) {
    const list = by.get(groupId) ?? [];
    list.push({ ...m, land: { x: landX, y: landY, z: landZ } });
    by.set(groupId, list);
  }
  const rows = [...by].map(([id, list]) => {
    const c = groupCentre(list);
    const { x, y, z, pitch, yaw, speed } = typicalThrow(list, c);
    return { id, c, best: JSON.stringify({ x, y, z, pitch, yaw, speed }) };
  });
  if (rows.length === 0) return;
  const col = (f: (c: (typeof rows)[number]["c"]) => number) => rows.map((r) => f(r.c));
  await tx.$executeRaw`
    UPDATE "LineupGroup" g SET "x" = u.x, "y" = u.y, "z" = u.z, "pitch" = u.pitch, "yaw" = u.yaw,
      "landX" = u.lx, "landY" = u.ly, "landZ" = u.lz, "best" = u.best::jsonb, "updatedAt" = now()
    FROM unnest(
      ${rows.map((r) => r.id)}::text[], ${col((c) => c.x)}::float8[], ${col((c) => c.y)}::float8[], ${col((c) => c.z)}::float8[],
      ${col((c) => c.pitch)}::float8[], ${col((c) => c.yaw)}::float8[],
      ${col((c) => c.land.x)}::float8[], ${col((c) => c.land.y)}::float8[], ${col((c) => c.land.z)}::float8[], ${rows.map((r) => r.best)}::text[]
    ) AS u(id, x, y, z, pitch, yaw, lx, ly, lz, best)
    WHERE g."id" = u.id`;
}

/** `syncMatchLineups` that never throws: the analysis and the page go on without lineups. */
export async function trySyncMatchLineups(prisma: PrismaClient, matchId: string): Promise<void> {
  try {
    await syncMatchLineups(prisma, matchId);
  } catch (error) {
    console.error(`[lineups] grouping FAILED match=${matchId}:`, error);
  }
}

/** Matches of a map not in groups yet (analysed earlier, or by older rules), newest first, within a time budget. */
export async function catchUpLineups(prisma: PrismaClient, map: string, matchIds?: string[]): Promise<void> {
  const until = Date.now() + CATCH_UP_MS;
  const rows = await prisma.match.findMany({
    where: { map, utility: { some: {} }, OR: [{ lineupsVersion: null }, { lineupsVersion: { not: LINEUPS_STAMP } }], ...(matchIds && { id: { in: matchIds } }) },
    orderBy: { date: "desc" },
    select: { id: true },
    take: 50,
  });
  for (const m of rows) {
    if (Date.now() > until) return;
    await trySyncMatchLineups(prisma, m.id);
  }
}

// ─── Reading ─────────────────────────────────────────────

/** A stored group as a lineup, without counts. */
export function lineupOf(
  g: { id: string; type: string; technique: string; x: number; y: number; z: number; pitch: number; yaw: number; landX: number; landY: number; landZ: number; best: Prisma.JsonValue | null },
  placeOf: (p: Point3) => string | null
): Omit<Lineup, "side" | "samples" | "matches" | "players"> {
  const best = bestOf(g);
  const land = { x: g.landX, y: g.landY, z: g.landZ };
  return { ...best, key: g.id, type: g.type as GrenadeKind, technique: g.technique as ThrowTechnique, land, landPlace: placeOf(land), throwPlace: placeOf(best) };
}

/**
 * The base of a map: groups thrown at least LINEUP_MIN_SAMPLES times in
 * LINEUP_MIN_MATCHES matches of any account. Only the lineup itself: no names,
 * no matches. One demo uploaded twice counts once.
 */
export async function loadLineupBase(prisma: PrismaClient, map: string, placeOf: (p: Point3) => string | null): Promise<Lineup[]> {
  await catchUpLineups(prisma, map);
  const counts = await prisma.$queryRaw<Array<{ id: string; samples: number; matches: number; players: number; pros: number; ct: boolean; t: boolean }>>`
    SELECT o."groupId" AS id,
           COUNT(DISTINCT (o."steamId", o."throwTick", m."totalTicks"))::int AS samples,
           COUNT(DISTINCT m."totalTicks")::int AS matches,
           COUNT(DISTINCT o."steamId")::int AS players,
           (COUNT(DISTINCT (o."steamId", o."throwTick", m."totalTicks")) FILTER (WHERE u."pro"))::int AS pros,
           bool_or(o."side" = 'CT') AS ct, bool_or(o."side" = 'T') AS t
    FROM "LineupGroupThrow" o
    JOIN "Match" m ON m."id" = o."matchId"
    JOIN "DemoUpload" u ON u."matchId" = m."id" AND u."deletedAt" IS NULL
    WHERE m."map" = ${map}
    GROUP BY o."groupId"
    HAVING COUNT(DISTINCT (o."steamId", o."throwTick", m."totalTicks")) >= ${LINEUP_MIN_SAMPLES} AND COUNT(DISTINCT m."totalTicks") >= ${LINEUP_MIN_MATCHES}`;
  const byId = new Map(counts.map((c) => [c.id, c]));
  const groups = await prisma.lineupGroup.findMany({ where: { id: { in: [...byId.keys()] } } });
  return groups
    .map((g): Lineup => {
      const c = byId.get(g.id)!;
      return { ...lineupOf(g, placeOf), side: c.ct && c.t ? "both" : c.ct ? "CT" : "T", samples: c.samples, matches: c.matches, players: c.players, pros: c.pros };
    })
    .sort((a, b) => Number(canTrain(b)) - Number(canTrain(a)) || b.samples - a.samples || a.key.localeCompare(b.key));
}

/**
 * Ids of the lineups the player marked as mastered on a map. A mark from
 * before groups had ids is given to the group its old key describes; until
 * that group exists the mark just waits.
 */
export async function loadMastered(prisma: PrismaClient, userId: string, map: string): Promise<Set<string>> {
  const rows = await prisma.lineupMastery.findMany({ where: { userId, map }, select: { id: true, key: true, groupId: true } });
  const waiting = rows.filter((r) => !r.groupId);
  if (waiting.length > 0) {
    const groups = await prisma.lineupGroup.findMany({ where: { map }, select: { id: true, type: true, technique: true, x: true, y: true, landX: true, landY: true, _count: { select: { throws: true } } } });
    const candidates = groups.map(({ _count, ...g }) => ({ ...g, n: _count.throws })).filter((g) => g.n >= LINEUP_MIN_SAMPLES);
    for (const r of waiting) {
      r.groupId = nearestLegacyGroup(r.key, candidates);
      if (r.groupId) await prisma.lineupMastery.update({ where: { id: r.id }, data: { groupId: r.groupId } });
    }
  }
  return new Set(rows.flatMap((r) => (r.groupId ? [r.groupId] : [])));
}
