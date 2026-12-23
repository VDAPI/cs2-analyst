import type { FindingView } from "@/lib/findings/view";
import { TICK_RATE } from "@/lib/replay/types";

/** A mistake stays marked on the map this long before and after its moment. */
const MARK_TICKS = 2 * TICK_RATE;

/**
 * The one mistake to mark at `tick`: the picked one, else the nearest of the
 * selected player. With nobody selected the map stays clean.
 */
export function mistakeAt(
  roundFindings: FindingView[],
  tick: number,
  selected: string | null,
  activeId: string | null
): FindingView | null {
  let best: FindingView | null = null;
  for (const f of roundFindings) {
    const d = Math.abs(f.tick - tick);
    if (d > MARK_TICKS) continue;
    if (f.id === activeId) return f;
    if (f.steamId === selected && (!best || d < Math.abs(best.tick - tick))) best = f;
  }
  return best;
}
