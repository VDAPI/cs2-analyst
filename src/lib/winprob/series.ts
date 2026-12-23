/**
 * Win probability over a round (S14): the replay's strip, its jumps at kills,
 * the plant and the defuse, and the round's turning point.
 *
 * Pure module, covered by `npm run test:winprob`.
 */
import { stateAt, usableRound, type RoundContext, type Side } from "./features";
import { sideChance, type WinProbModelSpec } from "./model";

export interface WpPoint {
  tick: number;
  /** P(CT wins), 0–1. */
  ct: number;
}

export interface WpEvent {
  tick: number;
  kind: "kill" | "plant" | "defuse";
  /** Who did it (killer, planter, defuser). */
  steamId: string;
  victimSteamId?: string;
  side: Side;
  /** CT win probability just before and right after. */
  before: number;
  after: number;
}

export interface RoundSeries {
  roundNumber: number;
  freezeEnd: number;
  decided: number;
  winner: Side;
  points: WpPoint[];
  events: WpEvent[];
}

/** P(CT) every `stepS` seconds of live round time plus across every kill, the plant and the defuse start. */
export function roundSeries(ctx: RoundContext, model: WinProbModelSpec, stepS = 0.5): RoundSeries | null {
  if (!usableRound(ctx)) return null;
  const ct = (tick: number) => sideChance(model, stateAt(ctx, tick), "CT");
  const step = Math.max(1, Math.round(stepS * ctx.tickRate));
  const points: WpPoint[] = [];
  for (let t = ctx.freezeEnd; t < ctx.decided; t += step) points.push({ tick: t, ct: round3(ct(t)) });

  const events: WpEvent[] = [];
  for (const k of [...ctx.round.kills].sort((a, b) => a.tick - b.tick)) {
    if (k.tick <= ctx.freezeEnd || k.tick > ctx.decided) continue;
    const side = ctx.sideOf.get(k.attackerSteamId) ?? (ctx.sideOf.get(k.victimSteamId) === "CT" ? "T" : "CT");
    events.push({
      tick: k.tick,
      kind: "kill",
      steamId: k.attackerSteamId,
      victimSteamId: k.victimSteamId,
      side,
      before: round3(ct(k.tick - 1)),
      after: round3(ct(k.tick)),
    });
  }
  if (ctx.plant && ctx.plant.tick <= ctx.decided) {
    events.push({
      tick: ctx.plant.tick,
      kind: "plant",
      steamId: ctx.plant.playerSteamId,
      side: "T",
      before: round3(ct(ctx.plant.tick - 1)),
      after: round3(ct(ctx.plant.tick)),
    });
  }
  // Every start: a tap on the bomb first is not the defuse that decides the round.
  for (const defuse of ctx.round.bombs) {
    if (defuse.type !== "DEFUSE_BEGIN" || defuse.tick > ctx.decided) continue;
    events.push({
      tick: defuse.tick,
      kind: "defuse",
      steamId: defuse.playerSteamId,
      side: "CT",
      before: round3(ct(defuse.tick - 1)),
      after: round3(ct(defuse.tick)),
    });
  }
  events.sort((a, b) => a.tick - b.tick);
  // Close the line at the result.
  points.push({ tick: ctx.decided, ct: ctx.round.winner === "CT" ? 1 : 0 });
  return { roundNumber: ctx.round.number, freezeEnd: ctx.freezeEnd, decided: ctx.decided, winner: ctx.round.winner, points, events };
}

/** The round's biggest jump must beat the second one by this much to be called its turning point. */
export const TURNING_POINT_MARGIN = 0.1;

/** The one event that decided the round's course, or null when no jump stands out. */
export function turningPoint(events: WpEvent[]): WpEvent | null {
  const size = (e: WpEvent) => Math.abs(e.after - e.before);
  // Two kills on one tick carry the same jump: one event here.
  const moments = [...new Map(events.map((e) => [e.tick, e])).values()];
  const [first, second] = moments.sort((a, b) => size(b) - size(a));
  if (!first) return null;
  return size(first) - (second ? size(second) : 0) >= TURNING_POINT_MARGIN - 1e-9 ? first : null;
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
