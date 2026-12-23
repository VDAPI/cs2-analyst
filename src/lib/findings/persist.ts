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
import { detectFindings, FINDINGS_VERSION, type FindingDraft } from "./detect";
import { findingWp, getWpState, loadWinProbMatch, type FindingWp, type WpState } from "@/lib/winprob/persist";
import { freezeEndOf, WP_FEATURES_VERSION } from "@/lib/winprob/features";
import { withDecodeCache } from "@/lib/replay/decode-cache";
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
 * What they were scored with (model, its CS2 check, the pro pool) is kept
 * apart (`Match.findingsWpModel`): a change there only rescores the stored
 * rows in place, so finding ids survive it.
 */
export const findingsStamp = () => `${FINDINGS_STAMP}.w${WP_FEATURES_VERSION}.i${IMPACT_VERSION}`;

/** Bring up to `limit` outdated matches' stored costs and pro answers up to date, newest first. */
export async function refreshFindingsWp(prisma: PrismaClient, limit: number): Promise<void> {
  for (const pro of [false, true]) {
    const state = await getWpState(prisma, pro);
    const matches = await prisma.match.findMany({
      where: {
        findingsVersion: findingsStamp(),
        OR: [{ findingsWpModel: null }, { findingsWpModel: { not: state.stamp } }],
        upload: { status: "COMPLETED", deletedAt: null, pro },
      },
      orderBy: { date: "desc" },
      take: limit,
      select: { id: true },
    });
    for (const m of matches) await rescoreFindings(prisma, m.id, state);
  }
}

/** Rebuild the match's findings. Returns how many were stored. */
export function computeAndPersistFindings(prisma: PrismaClient, matchId: string): Promise<number> {
  // The analyses, the live-round clock and the impacts all read the same frames.
  return withDecodeCache(() => rebuildFindings(prisma, matchId));
}

async function rebuildFindings(prisma: PrismaClient, matchId: string): Promise<number> {
  const [mechanics, aim, tactics, utility, match] = await Promise.all([
    getMechanicsStats(prisma, matchId),
    getAimStats(prisma, matchId),
    getTacticsStats(prisma, matchId),
    getUtilityStats(prisma, matchId),
    prisma.match.findUnique({ where: { id: matchId }, select: { map: true, upload: { select: { pro: true } } } }),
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
  const detected = detectFindings({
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

  const drafts = await onLiveClock(prisma, matchId, detected);

  // What each mistake cost the team, and whether pros answer it (S14). A failure only loses these.
  const wpState = await getWpState(prisma, match?.upload?.pro ?? false);
  const wp = await findingWp(prisma, matchId, drafts, wpState);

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
        ...wpColumns(wp?.[i] ?? NO_WP),
      })),
    });
    // No stats yet (no replay data): leave the stamp unset so a later backfill
    // gets its findings built on the next view.
    await tx.match.update({
      where: { id: matchId },
      data: {
        findingsVersion:
          mechanics.length + aim.length + tactics.length + utility.length > 0 ? findingsStamp() : null,
        // Unset after a failure: the next view computes the costs again.
        findingsWpModel: wp ? wpState.stamp : null,
      },
    });
  }, ANALYSIS_TX);
  return drafts.length;
}

/**
 * Tick at which each round went live. Freeze time has a different length per
 * platform (and is longer with a timeout), so it is read from the frames, once:
 * decoding them costs too much to repeat on every visit (`Round.liveTick`).
 */
export async function loadLiveStarts(
  prisma: PrismaClient,
  matchId: string,
  rounds: number[]
): Promise<{ tickRate: number; startOf: Map<number, number> }> {
  const wanted = [...new Set(rounds)];
  const stored = await prisma.match.findUnique({
    where: { id: matchId },
    select: { tickRate: true, rounds: { where: { number: { in: wanted } }, select: { number: true, liveTick: true } } },
  });
  const startOf = new Map(stored?.rounds.flatMap((r) => (r.liveTick == null ? [] : [[r.number, r.liveTick] as const])));
  const missing = wanted.filter((n) => !startOf.has(n));
  if (missing.length > 0) {
    const match = await loadWinProbMatch(prisma, matchId, { rounds: missing });
    for (const r of match?.rounds ?? []) {
      const liveTick = freezeEndOf(r, match?.tickRate ?? 64);
      startOf.set(r.number, liveTick);
      // Without frames it is only a guess, and replay data can still arrive.
      if (r.frames.length > 0) await prisma.round.updateMany({ where: { matchId, number: r.number }, data: { liveTick } });
    }
  }
  return { tickRate: stored?.tickRate ?? 64, startOf };
}

/** Detectors time a moment from the round's first tick; the report shows the clock of the game. */
async function onLiveClock(prisma: PrismaClient, matchId: string, drafts: FindingDraft[]): Promise<FindingDraft[]> {
  if (drafts.length === 0) return drafts;
  const { tickRate, startOf } = await loadLiveStarts(prisma, matchId, drafts.map((d) => d.roundNumber));
  return drafts.map((d) => {
    const start = startOf.get(d.roundNumber);
    return start == null ? d : { ...d, roundTime: Math.max(0, Math.round(((d.tick - start) / tickRate) * 10) / 10) };
  });
}

/** The match's findings (optionally one player's), rebuilt first when stale. */
export async function getFindings(prisma: PrismaClient, matchId: string, steamId?: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { findingsVersion: true, findingsWpModel: true, upload: { select: { pro: true } } },
  });
  if (!match) return [];
  let changed = false;
  let stale = false;
  if (match.findingsVersion !== findingsStamp()) {
    await computeAndPersistFindings(prisma, matchId);
    changed = true;
  } else {
    const wpState = await getWpState(prisma, match.upload?.pro ?? false);
    if (match.findingsWpModel !== wpState.stamp) {
      // Computed in the background: the report opens at once, without numbers from an older check.
      rescoreInBackground(prisma, matchId, wpState);
      stale = true;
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
  const out = steamId ? rows.filter((f) => f.steamId === steamId) : [...rows];
  return stale ? out.map((f) => ({ ...f, ...wpColumns(NO_WP) })) : out;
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

const NO_WP: FindingWp = { impact: null, proReady: false };

const wpColumns = ({ impact, proReady }: FindingWp) => ({
  wpBefore: impact?.before ?? null,
  wpAfter: impact?.after ?? null,
  wpKind: impact?.kind ?? null,
  proReady,
});

const rescoring = new Set<string>();

function rescoreInBackground(prisma: PrismaClient, matchId: string, state: WpState): void {
  if (rescoring.has(matchId)) return;
  rescoring.add(matchId);
  void rescoreFindings(prisma, matchId, state)
    .catch((error) => console.error(`[findings] rescoring failed match=${matchId}:`, error))
    .finally(() => rescoring.delete(matchId));
}

/** Compute the stored findings' costs and pro answers again, keeping the rows. */
async function rescoreFindings(prisma: PrismaClient, matchId: string, state: WpState): Promise<void> {
  const rows = await prisma.finding.findMany({
    where: { matchId },
    select: { id: true, type: true, steamId: true, roundNumber: true, tick: true, targetSteamId: true },
  });
  const wp = await findingWp(prisma, matchId, rows, state);
  if (!wp) return; // stays stale, so the next view tries again
  const withData = rows.map((r, i) => ({ id: r.id, wp: wp[i] })).filter((r) => r.wp.impact || r.wp.proReady);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`findings:${matchId}`}))`;
    // Rebuilt meanwhile (a role correction): those rows carry their own costs.
    const current = await tx.finding.findMany({ where: { matchId }, select: { id: true } });
    const known = new Set(rows.map((r) => r.id));
    if (current.length !== rows.length || current.some((r) => !known.has(r.id))) return;
    await tx.finding.updateMany({ where: { matchId }, data: wpColumns(NO_WP) });
    for (const r of withData) await tx.finding.updateMany({ where: { id: r.id }, data: wpColumns(r.wp) });
    await tx.match.update({ where: { id: matchId }, data: { findingsWpModel: state.stamp } });
  }, ANALYSIS_TX);
}
