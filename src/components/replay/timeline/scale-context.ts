"use client";

/**
 * For things drawn over the timeline (the clip's range handles): pass them as
 * `children` of <RoundTimeline>. They land in a layer with the same size and
 * origin as the lines (absolute positions in px, `height: LINES_HEIGHT` from
 * layout.ts), above the markers and outside the slider, so their pointer and
 * key events never move the playhead. The layer itself lets clicks through:
 * set `pointer-events: auto` on what should catch them. For a drag, measure
 * from the layer: `xToTick(e.clientX - layer.getBoundingClientRect().left)`.
 *
 *   const { tickToX, xToTick, width, start, end } = useTimeScale();
 *   <div className="pointer-events-auto absolute" style={{ left: tickToX(from) }} />
 */
import { createContext, useContext } from "react";
import type { TimeScale } from "./layout";

export const TimeScaleContext = createContext<TimeScale | null>(null);

export function useTimeScale(): TimeScale {
  const scale = useContext(TimeScaleContext);
  if (!scale) throw new Error("useTimeScale outside <RoundTimeline>");
  return scale;
}
