/**
 * "Co zrobiłby pro" (S14): the player's situation at a mistake, matched
 * against the same situations in pro demos, and what the pros did next.
 *
 * A situation is one alive player at one moment: map, side, players alive
 * on each side, bomb planted, time left, position and HP. Every pro demo
 * stores one row per alive player every SITUATION_STEP_S seconds
 * (`ProSituation`), with the action that player took in the next
 * ACTION_HORIZON_S seconds and how the team's win probability moved over
 * them. The search keeps rows with the same map, side, bomb state and alive
 * counts, close in place and time, one per pro round, and counts what the pros
 * did: held, pushed, fell back, used utility, planted or defused. Without
 * MIN_PRO_ROUNDS rounds from MIN_PRO_MATCHES matches there is no answer (and
 * the report shows no button). The closest examples open as 2D clips.
 *
 * Actions describe what the pro did, judged after the fact from positions
 * (closer to / farther from the nearest enemy); they are a description, not
 * a judgement of what the pro could know.
 *
 * Pure module, covered by `npm run test:winprob`.
 */
import { BOMB_TIME_S, otherSide, playersAt, stateAt, type RoundContext, type Side, type Vec3 } from "./features";
import { predictSide, type WinProbModelSpec } from "./model";

export const SITUATIONS_VERSION = 2;
export const SITUATION_STEP_S = 2;
export const ACTION_HORIZON_S = 5;
/** Closing or opening the distance to the nearest enemy by more than this is a push / fall back. */
const ENGAGE_DELTA = 250;
/** Moving less than this is holding. */
const HOLD_MOVE = 200;
/** A grenade detonating this long after the horizon was still thrown inside it. */
const GRENADE_FLIGHT_S = 2;
/** …and at least this long (a grenade popping sooner was thrown before the decision). */
const GRENADE_MIN_FLIGHT_S = 1;

export const PRO_ACTIONS = ["plant", "defuse", "utility", "push", "fall_back", "reposition", "hold"] as const;
export type ProAction = (typeof PRO_ACTIONS)[number];

export interface Situation {
  side: Side;
  aliveUs: number;
  aliveThem: number;
  planted: boolean;
  /** Round clock before the plant, bomb timer after. */
  timeLeft: number;
  x: number;
  y: number;
  z: number;
  hp: number;
}

export interface ActionResult {
  action: ProAction;
  kill: boolean;
  died: boolean;
}

/** One stored pro situation. */
export interface SituationRow extends Situation, ActionResult {
  roundNumber: number;
  tick: number;
  steamId: string;
  /** Team win probability at the moment and ACTION_HORIZON_S later (0–1). */
  wpBefore: number;
  wpAfter: number;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** The player's situation at `tick`, or null when they are not alive there. */
export function situationAt(ctx: RoundContext, steamId: string, tick: number): Situation | null {
  const side = ctx.sideOf.get(steamId);
  if (!side) return null;
  const players = playersAt(ctx, tick);
  const me = players.find((p) => p.steamId === steamId);
  if (!me?.alive || !me.pos) return null;
  const f = stateAt(ctx, tick);
  return {
    side,
    aliveUs: side === "T" ? f.t_alive : f.ct_alive,
    aliveThem: side === "T" ? f.ct_alive : f.t_alive,
    planted: f.planted === 1,
    timeLeft: r1(f.time_left),
    x: Math.round(me.pos.x),
    y: Math.round(me.pos.y),
    z: Math.round(me.pos.z),
    hp: me.health,
  };
}

/** The nearest alive enemy at `tick`: its id and distance. */
function nearestEnemy(ctx: RoundContext, side: Side, tick: number, at: Vec3): { steamId: string; d: number } | null {
  let best: { steamId: string; d: number } | null = null;
  for (const p of playersAt(ctx, tick)) {
    if (p.side !== otherSide(side) || !p.alive || !p.pos) continue;
    const d = dist(p.pos, at);
    if (!best || d < best.d) best = { steamId: p.steamId, d };
  }
  return best;
}

/** Where that enemy was at `tick`, or just before he died if that was earlier. */
function enemyPosAt(ctx: RoundContext, steamId: string, tick: number): Vec3 | null {
  const death = ctx.deathTick.get(steamId);
  const at = death != null && death <= tick ? death - 1 : tick;
  return playersAt(ctx, at).find((p) => p.steamId === steamId)?.pos ?? null;
}

/** What the player did in the next ACTION_HORIZON_S seconds after `tick`. */
export function actionAfter(ctx: RoundContext, steamId: string, tick: number): ActionResult | null {
  const side = ctx.sideOf.get(steamId);
  if (!side) return null;
  const tr = ctx.tickRate;
  const until = tick + ACTION_HORIZON_S * tr;
  const death = ctx.deathTick.get(steamId);
  const died = death != null && death > tick && death <= until;
  const kill = ctx.round.kills.some((k) => k.attackerSteamId === steamId && k.tick > tick && k.tick <= until);
  const result = (action: ProAction): ActionResult => ({ action, kill, died });

  const bombBy = (type: string) =>
    ctx.round.bombs.some((b) => b.type === type && b.playerSteamId === steamId && b.tick > tick && b.tick <= until);
  if (side === "T" && (bombBy("PLANT_BEGIN") || bombBy("PLANTED"))) return result("plant");
  if (side === "CT" && (bombBy("DEFUSE_BEGIN") || bombBy("DEFUSED"))) return result("defuse");
  if (
    ctx.round.grenades.some(
      (g) => g.throwerSteamId === steamId &&
        g.tick > tick + GRENADE_MIN_FLIGHT_S * tr &&
        g.tick <= until + GRENADE_FLIGHT_S * tr
    )
  ) {
    return result("utility");
  }

  const end = died ? death! - 1 : Math.min(until, ctx.round.endTick);
  const now = playersAt(ctx, tick).find((p) => p.steamId === steamId);
  const later = playersAt(ctx, end).find((p) => p.steamId === steamId);
  if (!now?.pos || !later?.pos) return null;
  // Closer to / further from the same enemy (killing him must not read as falling back).
  const enemy = nearestEnemy(ctx, side, tick, now.pos);
  const enemyLater = enemy ? enemyPosAt(ctx, enemy.steamId, end) : null;
  if (enemy && enemyLater) {
    const after = dist(later.pos, enemyLater);
    if (enemy.d - after > ENGAGE_DELTA) return result("push");
    if (after - enemy.d > ENGAGE_DELTA) return result(kill ? "push" : "fall_back");
  }
  return result(dist(now.pos, later.pos) > HOLD_MOVE ? "reposition" : "hold");
}

/** Situation rows of one round of a pro demo (every alive player every SITUATION_STEP_S s). */
export function roundSituations(ctx: RoundContext, model: WinProbModelSpec): SituationRow[] {
  const out: SituationRow[] = [];
  const tr = ctx.tickRate;
  const step = Math.round(SITUATION_STEP_S * tr);
  // Leave out the last seconds: nothing that follows them is a decision any more.
  const last = ctx.decided - ACTION_HORIZON_S * tr;
  for (let tick = ctx.freezeEnd + step; tick <= last; tick += step) {
    const feats = stateAt(ctx, tick);
    const featsLater = stateAt(ctx, Math.min(tick + ACTION_HORIZON_S * tr, ctx.decided - 1));
    for (const [steamId] of ctx.sideOf) {
      const s = situationAt(ctx, steamId, tick);
      if (!s) continue;
      // Bomb about to go off: no decision left to compare.
      if (s.planted && s.timeLeft < BOMB_TIME_S * 0.05) continue;
      const a = actionAfter(ctx, steamId, tick);
      if (!a) continue;
      out.push({
        ...s,
        ...a,
        roundNumber: ctx.round.number,
        tick,
        steamId,
        wpBefore: predictSide(model, feats, s.side),
        wpAfter: predictSide(model, featsLater, s.side),
      });
    }
  }
  return out;
}

// ─── Search ──────────────────────────────────────────────

/** Rows the summary needs from a stored situation. */
export interface Candidate extends Situation, ActionResult {
  id: string;
  matchId: string;
  roundNumber: number;
  tick: number;
  steamId: string;
}

/** A pro moment farther than this (units) or this many seconds away is another situation. */
export const MAX_DISTANCE = 500;
export const MAX_TIME_GAP_S = 10;
/** An answer needs this many different pro rounds from this many pro matches. */
export const MIN_PRO_ROUNDS = 5;
export const MIN_PRO_MATCHES = 3;
/** Rounds counted at most, the closest ones. */
export const MAX_PRO_ROUNDS = 10;

/** Distance between two situations; Infinity when they are not the same situation. */
export function situationDistance(a: Situation, b: Situation): number {
  if (a.side !== b.side || a.planted !== b.planted) return Infinity;
  if (a.aliveUs !== b.aliveUs || a.aliveThem !== b.aliveThem) return Infinity;
  const place = Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 2);
  const time = Math.abs(a.timeLeft - b.timeLeft);
  if (place > MAX_DISTANCE || time > MAX_TIME_GAP_S) return Infinity;
  return Math.hypot(place / MAX_DISTANCE, time / MAX_TIME_GAP_S, (a.hp - b.hp) / 100);
}

export interface ProAnswer {
  /** Different pro rounds counted, and the matches they come from. */
  rounds: number;
  matches: number;
  /** How many of those rounds each action was taken in, most common first. */
  actions: Array<{ action: ProAction; n: number }>;
  /** Ids of the counted rows, nearest first. */
  nearest: string[];
}

/** What pros did in the same situation, or null when there are too few of them to say. */
export function similarSituations(query: Situation, candidates: Candidate[]): ProAnswer | null {
  const ranked = candidates
    .map((c) => ({ c, d: situationDistance(query, c) }))
    .filter((x) => Number.isFinite(x.d))
    .sort((a, b) => a.d - b.d || a.c.matchId.localeCompare(b.c.matchId));
  // One pro round is one decision, however many of its moments are close.
  // The same player at the same tick in two matches is one demo added twice.
  const seen = new Set<string>();
  const picked: Candidate[] = [];
  for (const { c } of ranked) {
    const round = `${c.matchId}:${c.roundNumber}`;
    const moment = `${c.steamId}@${c.tick}`;
    if (seen.has(round)) continue;
    // Also when skipped: the copy's other moments of this round must not count either.
    seen.add(round);
    if (seen.has(moment)) continue;
    seen.add(moment);
    picked.push(c);
    if (picked.length === MAX_PRO_ROUNDS) break;
  }
  const matches = new Set(picked.map((c) => c.matchId)).size;
  if (picked.length < MIN_PRO_ROUNDS || matches < MIN_PRO_MATCHES) return null;
  const actions = PRO_ACTIONS.map((action) => ({ action, n: picked.filter((c) => c.action === action).length }))
    .filter((a) => a.n > 0)
    .sort((a, b) => b.n - a.n);
  return { rounds: picked.length, matches, actions, nearest: picked.map((c) => c.id) };
}
