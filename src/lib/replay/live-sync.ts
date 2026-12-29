/**
 * Keeping viewers on the leader's moment: the server clock seen from this
 * device, where the leader is right now, and how to get there without a
 * visible jump. Pure, covered by scripts/test-replay-live.ts.
 */
import { TICK_RATE } from "./types";
import type { LiveState, LiveTiming } from "./live";

// ─── Server clock ────────────────────────────────────────

export interface ClockSample {
  /** Server time minus local time, ms. */
  offset: number;
  /** Time on the network, ms: the offset is off by at most half of it. */
  rtt: number;
}

/** One request seen from both ends (the NTP formula). */
export function clockSample(sentLocal: number, server: LiveTiming, gotLocal: number): ClockSample {
  return {
    offset: (server.received - sentLocal + (server.sent - gotLocal)) / 2,
    rtt: Math.max(0, gotLocal - sentLocal - (server.sent - server.received)),
  };
}

export const MAX_SAMPLES = 8;

/** The quickest of the recent samples is the most exact one. */
export function bestOffset(samples: ClockSample[]): number | null {
  if (samples.length === 0) return null;
  return samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
}

// ─── Order ───────────────────────────────────────────────

/** Messages overtake each other: only a newer one counts. */
export const isNewer = (seq: number, last: number): boolean => seq > last;

/** The next number: grows across the leader's reloads and devices too. */
export const nextSeq = (last: number, serverNow: number): number => Math.max(last + 1, Math.floor(serverNow));

// ─── Position ────────────────────────────────────────────

/** Where the leader stands at `serverNow`, inside the round. */
export function leaderTick(
  state: Pick<LiveState, "tick" | "playing" | "speed">,
  at: number,
  serverNow: number,
  round: { startTick: number; endTick: number }
): number {
  const elapsed = state.playing ? Math.max(0, serverNow - at) : 0;
  const tick = state.tick + (elapsed / 1000) * TICK_RATE * state.speed;
  return Math.min(round.endTick, Math.max(round.startTick, tick));
}

/** Seconds on the leader's game clock, without their round at hand. Null before they say it. */
export function leaderClock(state: Pick<LiveState, "clock" | "playing" | "speed" | "loading">, at: number, serverNow: number): number | null {
  if (state.clock == null || state.loading) return null;
  return Math.max(0, state.clock - (state.playing ? (Math.max(0, serverNow - at) / 1000) * state.speed : 0));
}

/** A gap under this (seconds of watching) is closed by playing a little faster or slower. */
export const SOFT_LIMIT_S = 0.5;
/** Nobody notices up to this much. */
const DEAD_ZONE_S = 0.01;
/** Playback speeds up or slows down by at most this share. */
const MAX_NUDGE = 0.25;
/** Gap closed in about this long. */
const SETTLE_S = 0.4;

export type Correction = { type: "none" } | { type: "jump" } | { type: "nudge"; ticks: number };

/**
 * What to do about being `gap` ticks behind the leader (negative = ahead)
 * after another `dt` seconds of playback.
 */
export function correction(gap: number, speed: number, dt: number): Correction {
  const seconds = gap / (TICK_RATE * speed);
  const off = Math.abs(seconds);
  if (off <= DEAD_ZONE_S) return { type: "none" };
  if (off > SOFT_LIMIT_S) return { type: "jump" };
  const step = Math.min(off * Math.min(1, dt / SETTLE_S), MAX_NUDGE * dt);
  return { type: "nudge", ticks: Math.sign(seconds) * step * TICK_RATE * speed };
}
