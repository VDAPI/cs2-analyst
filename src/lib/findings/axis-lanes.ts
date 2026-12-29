/**
 * How a place on the axis is drawn. Dots that would cover each other take turns on, above and below
 * the line; next to a player's big marker only above and below. Pure, in its
 * own file so a screen that only draws axes loads nothing else.
 */
export type Lane = -1 | 0 | 1;

export interface LanedDot {
  lane: Lane;
  /** Next to a marker: it has to clear the marker, not just another dot. */
  near: boolean;
}

/** `positions` ascending, in % of the axis; `gap` and `clear` are the widths of a dot and of half a marker on the same scale. */
export function axisLanes(positions: number[], markers: number[], { gap, clear }: { gap: number; clear: number }): LanedDot[] {
  // Two markers side by side already fill the line and what is under it.
  const crowded = markers.length > 1 && Math.abs(markers[0] - markers[1]) < clear;
  const last: Record<Lane, number> = { [-1]: -Infinity, 0: -Infinity, 1: -Infinity };
  return positions.map((pos) => {
    const near = markers.some((m) => Math.abs(m - pos) < clear);
    const lanes: Lane[] = !near ? [0, -1, 1] : crowded ? [-1] : [-1, 1];
    const lane = lanes.find((l) => pos - last[l] >= gap) ?? lanes.reduce((a, b) => (last[b] < last[a] ? b : a));
    last[lane] = pos;
    return { lane, near };
  });
}

/** Sharing a value with this many others is no place any more: "jak 8 innych". */
const CROWD_TIE = 3;
export const isCrowdTie = ({ from, to }: { from: number; to: number }): boolean => to - from >= CROWD_TIE;
