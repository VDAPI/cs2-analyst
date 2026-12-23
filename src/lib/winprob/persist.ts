/**
 * Round win probability in the DB (S14): loading a match's rounds for the
 * pure modules, storing training snapshots (WinProbData) and pro situations
 * (ProSituation), picking the model to score with, and the impact of
 * findings. The parse pipeline calls computeAndPersistWinProb() after the
 * findings; the parse worker backfills older matches on startup.
 */
import { createHash } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { decodeRoundTicksCached } from "@/lib/replay/decode-cache";
import { PLACE_CELL } from "@/lib/analysis/places";
import {
  buildRoundContext,
  matchSnapshots,
  siteCenters,
  WP_FEATURES,
  WP_FEATURES_VERSION,
  type RoundContext,
  type SiteCenters,
  type WpFrame,
  type WpMatch,
} from "./features";
import { FINDING_TYPES, isFindingType } from "@/lib/findings/catalog";
import { findingImpact, type Impact, type ImpactTarget } from "./impact";
import { isModelSpec, type WinProbModelSpec } from "./model";
import { CHECK_MODEL, PRIOR_ID, PRIOR_MODEL } from "./prior";
import {
  checkPool,
  MAX_MODEL_GAP,
  MIN_TEST_MATCHES,
  numberAllowed,
  openSlices,
  POOLS,
  type Pool,
  type Reliability,
  type Slice,
} from "./reliability";
import type { StoredSnapshots } from "./calibration";
import {
  actionAfter,
  MAX_DISTANCE,
  MAX_TIME_GAP_S,
  roundSituations,
  similarSituations,
  situationAt,
  SITUATIONS_VERSION,
  type ActionResult,
  type Candidate,
  type ProAction,
  type ProAnswer,
  type Situation,
} from "./situations";

// ─── Loading ─────────────────────────────────────────────

const SITES_TTL_MS = 10 * 60_000;
const sitesCache = new Map<string, { at: number; sites: SiteCenters }>();

/** Bombsite centres of a map, from its callouts and past plants. Cached for a few minutes. */
export async function getSiteCenters(prisma: PrismaClient, map: string): Promise<SiteCenters> {
  const hit = sitesCache.get(map);
  if (hit && Date.now() - hit.at < SITES_TTL_MS) return hit.sites;
  const [cells, plants] = await Promise.all([
    prisma.mapPlaceCell.findMany({
      where: { map, place: { in: ["BombsiteA", "BombsiteB"] } },
      select: { cx: true, cy: true, cz: true, place: true, count: true },
    }),
    prisma.bombEvent.findMany({
      where: { type: "PLANTED", round: { match: { map } } },
      select: { site: true, posX: true, posY: true, posZ: true },
      take: 500,
      orderBy: { tick: "desc" },
    }),
  ]);
  const centre = (c: number) => (c + 0.5) * PLACE_CELL;
  const sites = siteCenters(
    cells.map((c) => ({ place: c.place, x: centre(c.cx), y: centre(c.cy), z: centre(c.cz), count: c.count })),
    plants.map((p) => ({ site: p.site, x: p.posX, y: p.posY, z: p.posZ }))
  );
  sitesCache.set(map, { at: Date.now(), sites });
  return sites;
}

/** A match's rounds as the win-probability modules read them; `rounds` limits which rounds get frames decoded. */
export async function loadWinProbMatch(
  prisma: PrismaClient,
  matchId: string,
  opts: { rounds?: number[] } = {}
): Promise<(WpMatch & { map: string; pro: boolean }) | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      map: true,
      tickRate: true,
      upload: { select: { pro: true } },
      rounds: {
        where: opts.rounds ? { number: { in: opts.rounds } } : undefined,
        orderBy: { number: "asc" },
        select: {
          number: true,
          startTick: true,
          endTick: true,
          winner: true,
          winReason: true,
          ticks: true,
          kills: { select: { tick: true, attackerSteamId: true, victimSteamId: true } },
          bombs: {
            select: { tick: true, type: true, playerSteamId: true, posX: true, posY: true, posZ: true, site: true },
          },
          grenades: { select: { tick: true, throwerSteamId: true } },
          players: { select: { steamId: true, equipValue: true } },
        },
      },
    },
  });
  if (!match) return null;
  const sites = await getSiteCenters(prisma, match.map);
  return {
    map: match.map,
    pro: match.upload?.pro ?? false,
    tickRate: match.tickRate,
    sites,
    rounds: match.rounds.map((r) => ({
      number: r.number,
      startTick: r.startTick,
      endTick: r.endTick,
      winner: r.winner === "T" ? "T" : "CT",
      winReason: r.winReason,
      frames: r.ticks ? (decodeRoundTicksCached(r.ticks) as WpFrame[]) : [],
      kills: r.kills,
      bombs: r.bombs,
      grenades: r.grenades,
      equip: Object.fromEntries(r.players.map((p) => [p.steamId, p.equipValue])),
    })),
  };
}

// ─── Model ───────────────────────────────────────────────

export interface ActiveModel {
  /** WinProbModel id, or PRIOR_ID ("prior-<hash>"). */
  id: string;
  kind: string;
  spec: WinProbModelSpec;
  trained: boolean;
  /** Matches the model was trained on (0 for the prior). */
  nMatches: number;
}

const MODEL_TTL_MS = 60_000;
let modelCache: { at: number; model: ActiveModel } | null = null;

export const PRIOR: ActiveModel = { id: PRIOR_ID, kind: "prior", spec: PRIOR_MODEL, trained: false, nMatches: 0 };

/** The newest active trained model for the current features, or the prior. Cached for a minute. */
export async function getActiveModel(prisma: PrismaClient): Promise<ActiveModel> {
  if (modelCache && Date.now() - modelCache.at < MODEL_TTL_MS) return modelCache.model;
  let model = PRIOR;
  try {
    const row = await prisma.winProbModel.findFirst({
      // Only models trained on pro demos: the terms do not cover training on players' demos.
      where: { active: true, featuresVersion: WP_FEATURES_VERSION, metrics: { path: ["proOnly"], equals: true } },
      orderBy: { createdAt: "desc" },
      select: { id: true, kind: true, spec: true, nMatches: true },
    });
    if (row && isModelSpec(row.spec)) {
      model = { id: row.id, kind: row.kind, spec: row.spec, trained: true, nMatches: row.nMatches };
    }
  } catch (error) {
    console.error("[winprob] reading the model failed, using the prior:", error);
  }
  modelCache = { at: Date.now(), model };
  return model;
}

export function clearModelCache() {
  modelCache = null;
}

// ─── Snapshots and situations ────────────────────────────

/**
 * Store the match's training snapshots (and, for a pro demo, its situations).
 * `fromDemo`: the match was just parsed, so its data is clean (WinProbData.clean);
 * a backfill leaves that mark as it was. Returns the number of snapshots, 0
 * when no round has replay data.
 */
export async function computeAndPersistWinProb(
  prisma: PrismaClient,
  matchId: string,
  { fromDemo = false }: { fromDemo?: boolean } = {}
): Promise<number> {
  const match = await loadWinProbMatch(prisma, matchId);
  if (!match) return 0;
  const snaps = matchSnapshots(match);
  const rounds = new Set(snaps.map((s) => s.roundNumber)).size;
  const rows = snaps.map((s) => [
    s.roundNumber,
    s.tick,
    s.tWin,
    ...s.features.map((v) => (Number.isFinite(v) ? v : null)),
  ]);
  const data = {
    version: WP_FEATURES_VERSION,
    map: match.map,
    pro: match.pro,
    rounds,
    features: [...WP_FEATURES] as unknown as Prisma.InputJsonValue,
    rows: rows as unknown as Prisma.InputJsonValue,
    ...(fromDemo ? { clean: true } : {}),
  };
  await prisma.winProbData.upsert({ where: { matchId }, create: { matchId, ...data }, update: data });
  if (match.pro) await persistSituations(prisma, matchId, match);
  return snaps.length;
}

async function persistSituations(prisma: PrismaClient, matchId: string, match: WpMatch & { map: string }) {
  const model = await getActiveModel(prisma);
  const rows = match.rounds.flatMap((r) => {
    const ctx = buildRoundContext(r, match.tickRate, match.sites);
    return ctx.frames.length > 0 ? roundSituations(ctx, model.spec) : [];
  });
  await prisma.$transaction([
    prisma.proSituation.deleteMany({ where: { matchId } }),
    prisma.proSituation.createMany({
      data: rows.map((s) => ({
        matchId,
        version: SITUATIONS_VERSION,
        map: match.map,
        roundNumber: s.roundNumber,
        tick: s.tick,
        steamId: s.steamId,
        side: s.side,
        aliveUs: s.aliveUs,
        aliveThem: s.aliveThem,
        planted: s.planted,
        timeLeft: s.timeLeft,
        x: s.x,
        y: s.y,
        z: s.z,
        hp: Math.round(s.hp),
        action: s.action,
        kill: s.kill,
        died: s.died,
        wpBefore: s.wpBefore,
        wpAfter: s.wpAfter,
        modelId: model.id,
      })),
    }),
  ]);
}

/**
 * Snapshots for analysed matches that have none of the current version, and
 * situations for pro demos that have none (or older ones, or ones scored by
 * another model). The parse worker
 * runs this on startup. Returns how many matches were processed.
 */
export async function backfillWinProb(
  prisma: PrismaClient,
  { limit = 500, log }: { limit?: number; log?: (line: string) => void } = {}
): Promise<number> {
  const model = await getActiveModel(prisma);
  const matches = await prisma.match.findMany({
    where: {
      upload: { status: "COMPLETED", deletedAt: null },
      rounds: { some: { ticks: { isNot: null } } },
      OR: [
        { winProbData: null },
        { winProbData: { version: { not: WP_FEATURES_VERSION } } },
        { upload: { pro: true }, situations: { none: {} } },
        { upload: { pro: true }, situations: { some: { version: { not: SITUATIONS_VERSION } } } },
        // Pro situations scored by an older model: rescored so they compare with the player's numbers.
        { upload: { pro: true }, situations: { some: { modelId: { not: model.id } } } },
      ],
    },
    select: { id: true },
    orderBy: { date: "desc" },
    take: limit,
  });
  let done = 0;
  for (const m of matches) {
    try {
      await computeAndPersistWinProb(prisma, m.id);
      done++;
    } catch (err) {
      log?.(` match=${m.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  try {
    await refreshReliability(prisma);
    // Imported here: findings/persist imports this module.
    const { refreshFindingsWp } = await import("@/lib/findings/persist");
    await refreshFindingsWp(prisma, limit);
  } catch (err) {
    log?.(` checking the model failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  return done;
}

// ─── May numbers be shown? ───────────────────────────────

const RELIABILITY_KEY = "winprob:reliability";
/** Newest matches per pool the model is checked on. */
const TEST_MATCHES_MAX = 200;
/** Once there are enough matches, the check runs again after this many new ones (it takes some seconds of CPU). */
const TEST_EVERY = 10;
/** Snapshot sets read at a time (each is a few hundred KB). */
const TEST_BATCH = 20;
const RELIABILITY_TTL_MS = 60_000;
let reliabilityCache: { at: number; value: Reliability | null } | null = null;

/**
 * Check the active model on the stored CS2 matches and remember the result.
 * Runs with the backfill (after analyses, at worker start, from /admin/ml);
 * skipped while the model is the same and fewer than TEST_EVERY matches are new.
 */
export async function refreshReliability(prisma: PrismaClient): Promise<Reliability> {
  const model = await getActiveModel(prisma);
  // A trained model has seen the pro matches stored before it.
  const trainedAt = model.trained
    ? (await prisma.winProbModel.findUnique({ where: { id: model.id }, select: { createdAt: true } }))?.createdAt
    : undefined;
  const ids = {} as Record<Pool, string[]>;
  const progress: number[] = [];
  for (const pool of POOLS) {
    const where: Prisma.WinProbDataWhereInput = {
      version: WP_FEATURES_VERSION,
      pro: pool === "pro",
      clean: true,
      rounds: { gt: 0 },
      ...(pool === "pro" && trainedAt ? { createdAt: { gt: trainedAt } } : {}),
    };
    const total = await prisma.winProbData.count({ where });
    progress.push(total < MIN_TEST_MATCHES ? total : total - (total % TEST_EVERY));
    const rows = await prisma.winProbData.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: TEST_MATCHES_MAX,
      select: { id: true },
    });
    ids[pool] = rows.map((r) => r.id);
  }
  const data = progress.join("|");
  const stored = await readReliability(prisma);
  if (stored?.modelId === model.id && stored.data === data) return stored;

  const pools = {} as Reliability["pools"];
  for (const pool of POOLS) {
    const sets: StoredSnapshots[] = [];
    const seen = new Set<string>();
    if (ids[pool].length >= MIN_TEST_MATCHES) {
      for (let i = 0; i < ids[pool].length; i += TEST_BATCH) {
        const rows = await prisma.winProbData.findMany({
          where: { id: { in: ids[pool].slice(i, i + TEST_BATCH) } },
          select: { features: true, rows: true },
        });
        for (const r of rows) {
          // One demo uploaded by several teammates is one match.
          const key = createHash("sha1").update(JSON.stringify(r.rows)).digest("hex");
          if (seen.has(key)) continue;
          seen.add(key);
          sets.push({ features: r.features as string[], rows: r.rows as StoredSnapshots["rows"] });
        }
      }
    }
    const before = stored?.modelId === model.id ? stored.pools[pool] : undefined;
    pools[pool] = checkPool(sets, model.spec, before);
    if (sets.length === 0) pools[pool].matches = ids[pool].length;
  }
  const value = { modelId: model.id, data, pools };
  const json = JSON.stringify(value);
  await prisma.appSetting.upsert({
    where: { key: RELIABILITY_KEY },
    create: { key: RELIABILITY_KEY, value: json },
    update: { value: json },
  });
  reliabilityCache = { at: Date.now(), value };
  return value;
}

async function readReliability(prisma: PrismaClient): Promise<(Reliability & { data?: string }) | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: RELIABILITY_KEY } });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as Reliability & { data?: string };
  } catch {
    return null;
  }
}

/** The last check of the model (cached for a minute), null before the first one. */
export async function getReliability(prisma: PrismaClient): Promise<Reliability | null> {
  if (reliabilityCache && Date.now() - reliabilityCache.at < RELIABILITY_TTL_MS) return reliabilityCache.value;
  const value = await readReliability(prisma);
  reliabilityCache = { at: Date.now(), value };
  return value;
}

/** Pro matches needed before "co zrobiłby pro" is offered at all. */
export const MIN_PRO_POOL = 50;
/** Older reports are searched again whenever the pro pool grew by this many matches. */
const PRO_POOL_STEP = 10;

/** Everything the stored costs and pro answers of player (or pro) matches depend on. */
export interface WpState {
  model: ActiveModel;
  open: Set<Slice> | null;
  /** Pro demos are enough to answer "co zrobiłby pro". */
  proOpen: boolean;
  /** Changes when stored costs or pro answers must be computed again (Match.findingsWpModel). */
  stamp: string;
}

export async function getWpState(prisma: PrismaClient, pro: boolean): Promise<WpState> {
  const [model, reliability, proMatches] = await Promise.all([
    getActiveModel(prisma),
    getReliability(prisma),
    prisma.winProbData.count({ where: { pro: true } }),
  ]);
  const open = openSlices(reliability, pro ? "pro" : "player", model.id);
  const proOpen = proMatches >= MIN_PRO_POOL;
  const gate = open ? ["open", ...open].join("+") : "closed";
  return {
    model,
    open,
    proOpen,
    stamp: `${model.id}|${gate}|pro${proOpen ? Math.floor(proMatches / PRO_POOL_STEP) : 0}`,
  };
}

// ─── Findings: cost and pro answer ───────────────────────

export interface FindingWp {
  /** What the mistake cost, only where the model may show numbers. */
  impact: Impact | null;
  /** "Co zrobiłby pro" has an answer. */
  proReady: boolean;
}

/**
 * Cost and pro answer of each target (findings of one match), same order.
 * Never throws: null when they could not be computed, so the caller can try again.
 */
export async function findingWp(
  prisma: PrismaClient,
  matchId: string,
  targets: ImpactTarget[],
  state: WpState
): Promise<FindingWp[] | null> {
  const none = targets.map(() => ({ impact: null, proReady: false }));
  if (targets.length === 0 || (!state.open && !state.proOpen)) return none;
  try {
    const rounds = [...new Set(targets.map((t) => t.roundNumber))];
    const match = await loadWinProbMatch(prisma, matchId, { rounds });
    if (!match) return none;
    const ctxs = new Map<number, RoundContext>(
      match.rounds.map((r) => [r.number, buildRoundContext(r, match.tickRate, match.sites)])
    );
    const out: FindingWp[] = [];
    for (const t of targets) {
      const ctx = ctxs.get(t.roundNumber);
      const found = state.proOpen && ctx ? await proAnswer(prisma, match.map, ctx, { ...t, matchId }) : null;
      out.push({ impact: ctx ? verifiedImpact(t, ctx, state) : null, proReady: found != null });
    }
    return out;
  } catch (error) {
    console.error(`[winprob] finding costs failed match=${matchId}:`, error);
    return null;
  }
}

/** The cost, when its situation passed the CS2 check and a second model agrees with it. */
function verifiedImpact(t: ImpactTarget, ctx: RoundContext, state: WpState): Impact | null {
  const impact = findingImpact(t, ctx, state.model.spec);
  // Both the state that happened and the one it is compared with must have passed.
  if (!impact || !impact.states.every((f) => numberAllowed(state.open, f))) return null;
  const second = findingImpact(t, ctx, CHECK_MODEL);
  if (!second) return null;
  const gap = Math.abs(impact.after - impact.before - (second.after - second.before));
  return gap <= MAX_MODEL_GAP ? impact : null;
}

// ─── Co zrobiłby pro ─────────────────────────────────────

export interface ProExample {
  matchId: string;
  label: string;
  roundNumber: number;
  tick: number;
  steamId: string;
  name: string;
  action: ProAction;
}

export interface ProAdvice {
  /** The player's situation at the decision point (a few seconds before the mistake). */
  situation: Situation;
  /** What the player did from there. */
  you: ActionResult | null;
  answer: ProAnswer;
  /** The closest pro moments, for the clips. */
  examples: ProExample[];
}

type ProTarget = Pick<ImpactTarget, "type" | "steamId" | "tick"> & { matchId: string };

/** The decision point of a finding and what pros did in the same situation; null without an answer. */
async function proAnswer(prisma: PrismaClient, map: string, ctx: RoundContext, finding: ProTarget) {
  if (ctx.frames.length === 0) return null;
  const before = isFindingType(finding.type) ? FINDING_TYPES[finding.type].clip.before : 3;
  // The decision is made before the mistake shows: the start of the finding's clip.
  let decisionTick = Math.max(ctx.freezeEnd, finding.tick - Math.round(before * ctx.tickRate));
  let situation = situationAt(ctx, finding.steamId, decisionTick);
  for (let back = 1; !situation && back <= 3; back++) {
    decisionTick = Math.max(ctx.freezeEnd, finding.tick - back * ctx.tickRate);
    situation = situationAt(ctx, finding.steamId, decisionTick);
  }
  if (!situation) return null;

  const around = (v: number, d: number) => ({ gte: v - d, lte: v + d });
  const rows = await prisma.proSituation.findMany({
    where: {
      map,
      version: SITUATIONS_VERSION,
      side: situation.side,
      planted: situation.planted,
      aliveUs: situation.aliveUs,
      aliveThem: situation.aliveThem,
      timeLeft: around(situation.timeLeft, MAX_TIME_GAP_S),
      x: around(situation.x, MAX_DISTANCE),
      y: around(situation.y, MAX_DISTANCE),
      // Never compare a pro demo with itself.
      matchId: { not: finding.matchId },
    },
  });
  const candidates: Candidate[] = rows.map((r) => ({
    ...r,
    side: r.side === "T" ? "T" : "CT",
    action: r.action as ProAction,
  }));
  const answer = similarSituations(situation, candidates);
  return answer ? { situation, decisionTick, answer, rows } : null;
}

/** Clips offered next to the answer. */
const PRO_EXAMPLES = 3;

/** "Co zrobiłby pro" for one stored finding, or null when there is no answer. */
export async function proAdviceForFinding(
  prisma: PrismaClient,
  finding: ProTarget & { roundNumber: number }
): Promise<ProAdvice | null> {
  const match = await loadWinProbMatch(prisma, finding.matchId, { rounds: [finding.roundNumber] });
  const round = match?.rounds[0];
  if (!match || !round) return null;
  const ctx = buildRoundContext(round, match.tickRate, match.sites);
  const found = await proAnswer(prisma, match.map, ctx, finding);
  if (!found) return null;

  const byId = new Map(found.rows.map((r) => [r.id, r]));
  const near = found.answer.nearest.slice(0, PRO_EXAMPLES).map((id) => byId.get(id)!);
  const matchIds = [...new Set(near.map((r) => r.matchId))];
  const [uploads, players] = await Promise.all([
    prisma.demoUpload.findMany({ where: { matchId: { in: matchIds } }, select: { matchId: true, proLabel: true, fileName: true } }),
    prisma.matchPlayer.findMany({
      where: { matchId: { in: matchIds }, steamId: { in: near.map((r) => r.steamId) } },
      select: { matchId: true, steamId: true, name: true },
    }),
  ]);
  const labelOf = new Map(uploads.map((u) => [u.matchId, u.proLabel || u.fileName.replace(/\.dem(\.bz2)?$/i, "")]));
  const nameOf = new Map(players.map((p) => [`${p.matchId}:${p.steamId}`, p.name]));
  return {
    situation: found.situation,
    you: actionAfter(ctx, finding.steamId, found.decisionTick),
    answer: found.answer,
    examples: near.map((r) => ({
      matchId: r.matchId,
      label: labelOf.get(r.matchId) ?? "",
      roundNumber: r.roundNumber,
      tick: r.tick,
      steamId: r.steamId,
      name: nameOf.get(`${r.matchId}:${r.steamId}`) ?? "",
      action: r.action as ProAction,
    })),
  };
}
