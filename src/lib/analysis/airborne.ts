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

export interface HeightFrame {
  tick: number;
  players: Array<{ steamId: string; z: number }>;
}

/** Does gravity alone explain the height at frames k−2, k−1, k? null = not enough data. */
function inFreeFall(heights: Array<{ tick: number; z: number } | null>, tickRate: number): boolean | null {
  const [c, b, a] = heights;
  if (!a || !b || !c) return null;
  const dt1 = (a.tick - b.tick) / tickRate;
  const dt0 = (b.tick - c.tick) / tickRate;
  if (dt1 <= 0 || dt0 <= 0) return null;
  const drop = ((b.z - c.z) / dt0 - (a.z - b.z) / dt1) / ((dt0 + dt1) / 2);
  return Math.abs(drop - GRAVITY) <= GRAVITY * GRAVITY_TOLERANCE;
}

/**
 * `i` = index of the last frame at or before the tick (frames sorted by tick).
 * Both the samples up to `i` and the ones up to `i + 1` must look like free
 * fall: one alone is often a landing or a step off a ledge.
 */
export function airborneAtFrame(frames: HeightFrame[], i: number, steamId: string, tickRate: number): boolean {
  const at = (k: number) => {
    const z = frames[k]?.players.find((p) => p.steamId === steamId)?.z;
    return z === undefined ? null : { tick: frames[k].tick, z };
  };
  const h = [at(i - 2), at(i - 1), at(i), at(i + 1)];
  return inFreeFall(h.slice(0, 3), tickRate) === true && inFreeFall(h.slice(1), tickRate) === true;
}
