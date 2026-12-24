export type Side = "center" | "left" | "right";

interface Spot {
  x: number;
  y: number;
}
interface Box {
  y: number;
  w: number;
  h: number;
}

/** A player with their label takes about this much around the token, CSS pixels. */
const ROOM_X = 34;
const ROOM_Y = 30;
/** Gap to the edges of the map. */
const GAP = 6;

/** Where a `box` at the bottom of a map of this width hides the fewest players; the middle unless a corner is better. */
export function quietSide(players: readonly Spot[], width: number, box: Box): Side {
  const low = players.filter((p) => p.y > box.y - ROOM_Y && p.y < box.y + box.h + ROOM_Y);
  const hidden = (left: number) => low.filter((p) => p.x > left - ROOM_X && p.x < left + box.w + ROOM_X).length;
  let best: Side = "center";
  let least = hidden((width - box.w) / 2);
  for (const [side, left] of [["left", GAP], ["right", width - GAP - box.w]] as const) {
    const n = hidden(left);
    if (n < least) [best, least] = [side, n];
  }
  return best;
}
