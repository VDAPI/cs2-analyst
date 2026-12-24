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
import { createContext, useContext, type RefObject } from "react";
import type { TimeScale } from "./layout";

export const TimeScaleContext = createContext<TimeScale | null>(null);

export function useTimeScale(): TimeScale {
  const scale = useContext(TimeScaleContext);
  if (!scale) throw new Error("useTimeScale outside <RoundTimeline>");
  return scale;
}

/** Another mark on the row of mistakes. The timeline catches the pointer for it, so dragging over it still scrubs. */
export interface ExtraMark {
  x: number;
  /** Shown on hover. */
  label: string;
  open: () => void;
}

export interface EventRow {
  /** Where the mistakes stand, px. */
  taken: number[];
  /** Filled by a child of <RoundTimeline>, read when the pointer moves. */
  extras: RefObject<ExtraMark[]>;
}

export const EventRowContext = createContext<EventRow | null>(null);
