/**
 * The replay's one clock, the same the player saw in the game: 1:55 counting
 * down from the end of freeze time, 0:40 after the plant. Pure, covered by
 * `npm run test:replay`.
 */
import { TICK_RATE, type ReplayBombEvent, type RoundData, type TickFrame } from "./types";

export const ROUND_S = 115;
export const BOMB_S = 40;
/** Used when nobody ever moves (no frames): the usual competitive freeze time. */
const DEFAULT_FREEZE_S = 20;
/**
 * A step shorter than this many units between two samples is not a move, and
 * one longer is the respawn teleport at the start of the round.
 */
const MIN_STEP_U = 2;
const MAX_SPEED_U_S = 400;

/**
 * End of freeze time = the first sample after which somebody walks. Read from
 * positions, not the stored velocity (four times too high in analyses made
 * before 2026-12-23).
 */
export function freezeEndTick(frames: TickFrame[], startTick: number): number {
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    const dt = (b.tick - a.tick) / TICK_RATE;
    if (dt <= 0) continue;
    const before = new Map(a.players.map((p) => [p.steamId, p]));
    const moved = b.players.some((p) => {
      const q = before.get(p.steamId);
      if (!q || !p.isAlive || !q.isAlive) return false;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      return d > MIN_STEP_U && d / dt <= MAX_SPEED_U_S;
    });
    if (moved) return a.tick;
  }
  return startTick + DEFAULT_FREEZE_S * TICK_RATE;
}

/** The plant that counts at `tick`, or null. */
export function plantAt(bombs: ReplayBombEvent[], tick: number): ReplayBombEvent | null {
  return bombs.find((b) => b.type === "PLANTED" && b.tick <= tick) ?? null;
}

/** Seconds on the game clock at `tick` (never below 0). */
export function clockSeconds(round: { bombEvents: ReplayBombEvent[]; freezeEnd: number }, tick: number): number {
  const plant = plantAt(round.bombEvents, tick);
  const left = plant
    ? BOMB_S - (tick - plant.tick) / TICK_RATE
    : Math.min(ROUND_S, ROUND_S - (tick - round.freezeEnd) / TICK_RATE);
  return Math.max(0, left);
}

/** "1:49": rounded up like the game's clock. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function clockAt(round: Pick<RoundData, "bombEvents"> & { freezeEnd: number }, tick: number): string {
  return fmtClock(clockSeconds(round, tick));
}
