/** Name of a spot on the tactic board. Runs in the browser; the polygons come from board-places.ts. */
import type { XY } from "./board";
import { insidePolygon } from "./zones";

export interface BoardPlace {
  name: string;
  points: XY[];
}

/** A spot just off every polygon (a landing on a roof) still gets the nearest name, up to this far. */
const NEAR = 0.035;

/** `places` smallest first. */
export function placeAt(places: BoardPlace[], [x, y]: XY): string | null {
  const inside = places.find((p) => insidePolygon(x, y, p.points));
  if (inside) return inside.name;
  let best: { name: string; d: number } | null = null;
  for (const p of places) for (const [px, py] of p.points) {
    const d = Math.hypot(px - x, py - y);
    if (d <= NEAR && (!best || d < best.d)) best = { name: p.name, d };
  }
  return best?.name ?? null;
}
