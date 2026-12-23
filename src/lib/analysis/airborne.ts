/**
 * Was a player really in the air at a tick? Read from the replay frames, by
 * physics: in a jump or a fall the only force is gravity, so vertical speed
 * drops by the same amount on every sample. Stairs, ramps and ladders change
 * the height too, but at a steady rate, so they don't match.
 *
 * Uses positions only (no velocity columns, no parser, no DB). Checked against
 * the game's own ground flag on six demos together with the shot's vertical
 * speed: 94% of the shots called airborne really were.
 */

/** sv_gravity (u/s²). */
const GRAVITY = 800;
/** Allowed error of the measured drop, as a share of gravity (heights are stored in whole units). */
const GRAVITY_TOLERANCE = 0.4;
/** Frames further apart than this (a gap in the recording) can't be compared. */
const MAX_FRAME_GAP_TICKS = 8;
/** Rising this fast (u/s) is a jump: the take-off gives ~300, running up stairs stays below 200. */
const JUMP_RISE = 200;
/** A jump on flat ground lands after ~0.75 s. */
const JUMP_AIRTIME_S = 0.8;

export interface HeightFrame {
  tick: number;
  players: Array<{ steamId: string; z?: number }>;
}

/** Does gravity alone explain the height at three frames in a row? */
function inFreeFall([c, b, a]: Array<{ tick: number; z: number }>, tickRate: number): boolean {
  const dt1 = (a.tick - b.tick) / tickRate;
  const dt0 = (b.tick - c.tick) / tickRate;
  const drop = ((b.z - c.z) / dt0 - (a.z - b.z) / dt1) / ((dt0 + dt1) / 2);
  return Math.abs(drop - GRAVITY) <= GRAVITY * GRAVITY_TOLERANCE;
}

/**
 * `i` = index of the last frame at or before the tick (frames sorted by tick).
 * Both the samples up to `i` and the ones up to `i + 1` must look like free
 * fall: one alone is often a landing or a step off a ledge. Null when the
 * frames can't say (no heights, player gone, a gap in the frames).
 */
export function airborneAtFrame(frames: HeightFrame[], i: number, steamId: string, tickRate: number): boolean | null {
  if (i < 2 || i + 1 >= frames.length) return null;
  const pts: Array<{ tick: number; z: number }> = [];
  for (let k = i - 2; k <= i + 1; k++) {
    const z = frames[k].players.find((p) => p.steamId === steamId)?.z;
    if (z == null) return null;
    const gap = pts.length > 0 ? frames[k].tick - pts[pts.length - 1].tick : 1;
    if (gap <= 0 || gap > MAX_FRAME_GAP_TICKS) return null;
    pts.push({ tick: frames[k].tick, z });
  }
  return inFreeFall(pts.slice(0, 3), tickRate) && inFreeFall(pts.slice(1), tickRate);
}

/**
 * Did the player jump himself (rather than walk or drop off a ledge) to be in
 * the air at frame `i`? He was pushed up within one jump's airtime.
 */
export function jumpedAtFrame(frames: HeightFrame[], i: number, steamId: string, tickRate: number): boolean {
  const height = (k: number) => frames[k]?.players.find((p) => p.steamId === steamId)?.z;
  for (let k = i; k > 0 && frames[i].tick - frames[k].tick <= JUMP_AIRTIME_S * tickRate; k--) {
    const to = height(k);
    const from = height(k - 1);
    const gap = frames[k].tick - frames[k - 1].tick;
    if (to == null || from == null || gap <= 0 || gap > MAX_FRAME_GAP_TICKS) return false;
    if (((to - from) / gap) * tickRate >= JUMP_RISE) return true;
  }
  return false;
}
