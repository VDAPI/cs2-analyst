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

const PLACES = ["center", "left", "right"] as const;

/**
 * Where a sentence in this part of the map (spots counted from its corner)
 * hides the fewest players: at the bottom in the middle, else in a corner,
 * else at the top, in one of the places free of buttons. `boxes`: its shapes,
 * the best one first; the next one only gets a say when it hides fewer.
 */
export function quietSpot(players: readonly Spot[], area: Box, boxes: readonly Box[], tops: (box: Box) => readonly Top[]): { side: Side; box: number } {
  let best: { side: Side; box: number } = { side: "center", box: 0 };
  let least = Infinity;
  boxes.forEach((box, i) => {
    if (least === 0) return;
    for (const side of [...PLACES, ...tops(box)]) {
      const at = corner(side, area, box);
      const n = players.filter((p) => p.x > at.x - TOKEN && p.x < at.x + box.w + TOKEN && p.y > at.y - TOKEN && p.y < at.y + box.h + TOKEN).length;
      if (n < least) [best, least] = [{ side, box: i }, n];
    }
  });
  return best;
}

/** The same with one shape. */
export const quietSide = (players: readonly Spot[], area: Box, box: Box, tops: readonly Top[] = ["top"]): Side => quietSpot(players, area, [box], () => tops).side;

/** The box as a row of circles that the players' labels keep off. */
export function boxCovers(side: Side, area: Box, box: Box): Circle[] {
  const at = corner(side, area, box);
  const r = box.h / 2;
  const n = Math.max(1, Math.ceil((box.w - box.h) / r) + 1);
  return Array.from({ length: n }, (_, i) => ({ x: at.x + (n === 1 ? box.w / 2 : r + ((box.w - box.h) * i) / (n - 1)), y: at.y + r, r }));
}
