/**
 * "Mastered" marks from before lineups had stored ids. Their key was the
 * rounded middle of the group ("SMOKE:jump:-12:40:3:-18": start / 16 u, landing
 * / 64 u), which changed as the group grew; it still says where the lineup is.
 */
import { LAND_TOL, START_TOL } from "@/lib/analysis/lineups";

const KEY = /^([A-Z]+):([a-z]+):(-?\d+):(-?\d+):(-?\d+):(-?\d+)$/;

interface LegacyTarget {
  id: string;
  type: string;
  technique: string;
  x: number;
  y: number;
  landX: number;
  landY: number;
}

/** The group an old key describes: same grenade and technique, nearest within the grouping distances plus the key's rounding. */
export function nearestLegacyGroup(key: string, groups: readonly LegacyTarget[]): string | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const [x, y, lx, ly] = [+m[3] * 16, +m[4] * 16, +m[5] * 64, +m[6] * 64];
  let best: string | null = null;
  let bestOff = Infinity;
  for (const g of groups) {
    if (g.type !== m[1] || g.technique !== m[2]) continue;
    const start = Math.hypot(g.x - x, g.y - y);
    const land = Math.hypot(g.landX - lx, g.landY - ly);
    if (start > START_TOL + 12 || land > LAND_TOL + 46) continue;
    const off = start / START_TOL + land / LAND_TOL;
    if (off < bestOff) {
      best = g.id;
      bestOff = off;
    }
  }
  return best;
}
