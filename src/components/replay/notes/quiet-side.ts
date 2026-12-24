import type { Circle } from "@/lib/canvas/spread";

export type Top = "top" | "top-left" | "top-right";
export type Side = "center" | "left" | "right" | Top;

interface Spot {
  x: number;
  y: number;
}
interface Box {
  w: number;
  h: number;
}

/** Half a player's token with its tip, CSS pixels. Their label moves out of the way by itself (`boxCovers`). */
const TOKEN = 14;

const corner = (side: Side, area: Box, box: Box): Spot => ({
  x: side.endsWith("left") ? 0 : side.endsWith("right") ? area.w - box.w : (area.w - box.w) / 2,
  y: side.startsWith("top") ? 0 : area.h - box.h,
});

/**
 * Where a `box` in this part of the map (spots counted from its corner) hides
 * the fewest players: at the bottom in the middle, else in a corner, else at
 * the top, in one of the places free of buttons.
 */
export function quietSide(players: readonly Spot[], area: Box, box: Box, tops: readonly Top[] = ["top"]): Side {
  let best: Side = "center";
  let least = Infinity;
  for (const side of ["center", "left", "right", ...tops] as const) {
    const at = corner(side, area, box);
    const n = players.filter((p) => p.x > at.x - TOKEN && p.x < at.x + box.w + TOKEN && p.y > at.y - TOKEN && p.y < at.y + box.h + TOKEN).length;
    if (n < least) [best, least] = [side, n];
  }
  return best;
}

/** The box as a row of circles that the players' labels keep off. */
export function boxCovers(side: Side, area: Box, box: Box): Circle[] {
  const at = corner(side, area, box);
  const r = box.h / 2;
  const n = Math.max(1, Math.ceil((box.w - box.h) / r) + 1);
  return Array.from({ length: n }, (_, i) => ({ x: at.x + (n === 1 ? box.w / 2 : r + ((box.w - box.h) * i) / (n - 1)), y: at.y + r, r }));
}
