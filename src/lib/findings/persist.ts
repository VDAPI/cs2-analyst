/**
 * Build and store a match's Findings from the stored analysis (MechanicsStats,
 * AimStats, TacticsStats, UtilityStats), and read them back. Called by the parse pipeline after the
 * mechanics/aim/tactics/utility stats, and lazily by the report, the replay and the findings
 * API for matches analysed before S10 or with older analysis versions.
 */
import { ANALYSIS_TX } from "@/lib/analysis/tx";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getMechanicsStats } from "@/lib/analysis/persist-mechanics";
import { getAimStats } from "@/lib/analysis/persist-aim";
import { MECHANICS_VERSION, type MovementMoment } from "@/lib/analysis/movement";
import { AIM_VERSION, type AimMoment } from "@/lib/analysis/aim";
import { getMapLineups, getPlaceLookup, getUtilityStats } from "@/lib/analysis/persist-utility";
import { UTILITY_VERSION, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
import { getTacticsStats } from "@/lib/analysis/persist-tactics";
import { TACTICS_VERSION, type TacticsMoment } from "@/lib/analysis/tactics";
import { detectFindings, FINDINGS_VERSION } from "./detect";
import { findingImpacts, getActiveModel } from "@/lib/winprob/persist";
import { WP_FEATURES_VERSION } from "@/lib/winprob/features";
import { IMPACT_VERSION } from "@/lib/winprob/impact";
import { ROLES_VERSION } from "@/lib/roles/roles";
import { loadMatchRoleOf } from "@/lib/roles/corrections";
import type { RoleOf } from "@/lib/roles/effective";

/**
 * Stored findings are valid while detectors and the analyses they read are
 * unchanged; any version bump rebuilds them on next view.
 */
export const FINDINGS_STAMP = `f${FINDINGS_VERSION}.m${MECHANICS_VERSION}.a${AIM_VERSION}.t${TACTICS_VERSION}.u${UTILITY_VERSION}.r${ROLES_VERSION}`;

/**
 * The stamp also covers how the win-probability impacts are measured (S14).
 * The model they were scored with is kept apart (`Match.findingsWpModel`): a
 * retrain only rescores the stored rows in place, so finding ids survive it.
 */
export const findingsStamp = () => `${FINDINGS_STAMP}.w${WP_FEATURES_VERSION}.i${IMPACT_VERSION}`;

/** Rebuild the match's findings. Returns how many were stored. */
export async function computeAndPersistFindings(prisma: PrismaClient, matchId: string): Promise<number> {
  const [mechanics, aim, tactics, utility, match] = await Promise.all([
    getMechanicsStats(prisma, matchId),
    getAimStats(prisma, matchId),
    getTacticsStats(prisma, matchId),
    getUtilityStats(prisma, matchId),
    prisma.match.findUnique({ where: { id: matchId }, select: { map: true } }),
  ]);
  // Callouts and the lineup base are map-wide; a failure only loses names/hints.
  let utilityContext = {};
  if (match && utility.length > 0) {
    try {
      const placeOf = await getPlaceLookup(prisma, match.map);
      utilityContext = { placeOf, lineups: await getMapLineups(prisma, match.map, placeOf) };
    } catch (error) {
      console.error(`[findings] lineups/callouts unavailable match=${matchId}:`, error);
    }
  }
  // Roles per round (S31): severity and advice follow the role. A failure only loses that.
  let roleOf: RoleOf | undefined;
  if (match) {
    try {
      roleOf = (await loadMatchRoleOf(prisma, matchId, match.map)) ?? undefined;
    } catch (error) {
      console.error(`[findings] roles unavailable match=${matchId}:`, error);
    }
  }
  const drafts = detectFindings({
    mechanics: mechanics.map((m) => ({ steamId: m.steamId, moments: m.moments as unknown as MovementMoment[] })),
    aim: aim.map((a) => ({ steamId: a.steamId, moments: a.moments as unknown as AimMoment[] })),
    tactics: tactics.map((t) => ({ steamId: t.steamId, moments: t.moments as unknown as TacticsMoment[] })),
    utility: utility.map((u) => ({
      steamId: u.steamId,
      moments: u.moments as unknown as UtilityMoment[],
      throws: u.throws as unknown as UtilityThrow[],
    })),
    utilityContext,
    roleOf,
  });

  // What each mistake cost the team (S14). A failure only loses the numbers.
  const model = await getActiveModel(prisma);
  const impacts = await findingImpacts(prisma, matchId, drafts, model);

  // Serialised per match: the report and the replay can both trigger a
  // rebuild on first view, and two interleaved delete+insert runs would
  // otherwise leave every finding twice.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`findings:${matchId}`}))`;
    await tx.finding.deleteMany({ where: { matchId } });
    await tx.finding.createMany({
      data: drafts.map((d, i) => ({
        ...d,
        matchId,
        values: d.values as unknown as Prisma.InputJsonValue,
        wpBefore: impacts[i]?.before ?? null,
        wpAfter: impacts[i]?.after ?? null,
        wpKind: impacts[i]?.kind ?? null,
      })),
    });
    // No stats yet (no replay data): leave the stamp unset so a later backfill
    // gets its findings built on the next view.
    await tx.match.update({
      where: { id: matchId },
      data: {
        findingsVersion:
          mechanics.length + aim.length + tactics.length + utility.length > 0 ? findingsStamp() : null,
        findingsWpModel: model.id,
      },
    });
  }, ANALYSIS_TX);
  return drafts.length;
}

/** The match's findings (optionally one player's), rebuilt first when stale. */
export async function getFindings(prisma: PrismaClient, matchId: string, steamId?: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { findingsVersion: true, findingsWpModel: true },
  });
  if (!match) return [];
  let changed = false;
  if (match.findingsVersion !== findingsStamp()) {
    await computeAndPersistFindings(prisma, matchId);
    changed = true;
  } else {
    const model = await getActiveModel(prisma);
    if (match.findingsWpModel !== model.id) {
      await rescoreFindingImpacts(prisma, matchId);
      changed = true;
    }
  }
  // S28: a match's findings only change when they are rebuilt or rescored, so
  // reports read them from a small in-process cache. The key carries what any
  // such write changes (stamp, model, row count, newest id), checked with one
  // cheap aggregate, so a rebuild in the worker is never served stale.
  const now = changed
    ? await prisma.match.findUnique({ where: { id: matchId }, select: { findingsVersion: true, findingsWpModel: true } })
    : match;
  const agg = await prisma.finding.aggregate({ where: { matchId }, _count: { _all: true }, _max: { id: true } });
  const key = [matchId, now?.findingsVersion, now?.findingsWpModel, agg._count._all, agg._max.id].join("|");
  let rows = findingsCache.get(key);
  if (rows) {
    findingsCache.delete(key);
  } else {
    rows = await prisma.finding.findMany({
      where: { matchId },
      orderBy: [{ roundNumber: "asc" }, { tick: "asc" }, { id: "asc" }],
    });
  }
  findingsCache.set(key, rows);
  while (findingsCache.size > FINDINGS_CACHE_SIZE) {
    const oldest = findingsCache.keys().next().value;
    if (oldest === undefined) break;
    findingsCache.delete(oldest);
  }
  return steamId ? rows.filter((f) => f.steamId === steamId) : [...rows];
}

/**
 * Rebuild findings stored by older rules, newest matches first, so lists that
 * read the rows directly (progress, training plan, clips) don't mix two sets
 * of rules until each match happens to be opened. Runs at worker startup.
 */
export async function backfillFindings(
  prisma: PrismaClient,
  { limit = 500, log }: { limit?: number; log?: (line: string) => void } = {}
): Promise<number> {
  const matches = await prisma.match.findMany({
    where: {
      upload: { status: "COMPLETED", deletedAt: null },
      OR: [{ findingsVersion: null }, { findingsVersion: { not: findingsStamp() } }],
      rounds: { some: { ticks: { isNot: null } } },
    },
    select: { id: true },
    orderBy: { date: "desc" },
    take: limit,
  });
  let done = 0;
  for (const m of matches) {
    try {
      await computeAndPersistFindings(prisma, m.id);
      done++;
    } catch (err) {
      log?.(` match=${m.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return done;
}

type FindingRow = Awaited<ReturnType<PrismaClient["finding"]["findMany"]>>[number];

/** Least recently used first (Map keeps insertion order). */
const findingsCache = new Map<string, FindingRow[]>();
const FINDINGS_CACHE_SIZE = 50;

/** Re-score the stored findings' win-probability costs with the active model, keeping the rows. */
async function rescoreFindingImpacts(prisma: PrismaClient, matchId: string): Promise<void> {
  const model = await getActiveModel(prisma);
  const rows = await prisma.finding.findMany({
    where: { matchId },
    select: { id: true, type: true, steamId: true, roundNumber: true, tick: true, targetSteamId: true },
  });
  const impacts = await findingImpacts(prisma, matchId, rows, model);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`findings:${matchId}`}))`;
    for (let i = 0; i < rows.length; i++) {
      const impact = impacts[i];
      await tx.finding.updateMany({
        where: { id: rows[i].id },
        data: { wpBefore: impact?.before ?? null, wpAfter: impact?.after ?? null, wpKind: impact?.kind ?? null },
      });
    }
    await tx.match.update({ where: { id: matchId }, data: { findingsWpModel: model.id } });
  }, ANALYSIS_TX);
}
