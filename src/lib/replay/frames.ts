/** Players between two stored samples. Pure. */
import type { PlayerSnapshot, TickFrame } from "./types";

/** Index of the last frame at or before `tick` (0 when `tick` is before the first). */
export function frameIndexAt(frames: TickFrame[], tick: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].tick <= tick) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

/** Shortest turn from `a` to `b` in degrees, `t` of the way. */
export function lerpYaw(a: number, b: number, t: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}

/** Everyone at `tick`: players alive in both samples glide, the rest stay where they are. */
export function playersAt(frames: TickFrame[], tick: number): PlayerSnapshot[] {
  if (frames.length === 0) return [];
  const i = frameIndexAt(frames, tick);
  const a = frames[i];
  const b = frames[i + 1];
  if (!b || tick <= a.tick) return a.players;
  const t = (tick - a.tick) / Math.max(1, b.tick - a.tick);
  const next = new Map(b.players.map((p) => [p.steamId, p]));
  return a.players.map((p) => {
    const q = next.get(p.steamId);
    if (!q || !p.isAlive || !q.isAlive) return p;
    return { ...p, x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, yaw: lerpYaw(p.yaw, q.yaw, t) };
  });
}
