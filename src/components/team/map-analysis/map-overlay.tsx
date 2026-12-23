"use client";

import { cn } from "@/lib/utils/cn";
import { focusCrop, radarPoint } from "@/lib/team/play-map";
import type { ItemTone } from "@/lib/team/map-view";

export interface OverlaySpot {
  id: string;
  at: [number, number];
  label: string;
  /** Balance inside the bubble, "11:3", with the place's name above it; without one it is a small dot. */
  text?: string;
  name?: string;
  /** Without one the button is invisible: the mark is already on the map (grenades). */
  tone?: ItemTone;
  active: boolean;
}

const TONE: Record<ItemTone, string> = {
  good: "bg-[var(--good)] text-[var(--on-accent)]",
  mistake: "bg-[var(--mistake)] text-[var(--on-accent)]",
  even: "bg-[var(--surface-4)] text-[var(--text-primary)]",
  few: "bg-[var(--surface-4)] text-[var(--text-secondary)]",
};

/**
 * On top of a whole-map `PlayMap`: every round's position as a small dot, and
 * the balance of each position as a bubble that picks it. Same crop as the map
 * below, so percentages line up.
 */
export function MapOverlay({ map, cloud = [], cloudColor, spots = [], onSpot }: { map: string; cloud?: Array<readonly [number, number]>; cloudColor?: string; spots?: OverlaySpot[]; onSpot?: (id: string) => void }) {
  const at = radarPoint(map);
  const crop = focusCrop(map, []);
  const pct = ([x, y]: readonly [number, number]) => {
    const p = at(x, y);
    return { left: ((p[0] - crop.x) / crop.w) * 100, top: ((p[1] - crop.y) / crop.h) * 100 };
  };
  return (
    <div className="pointer-events-none absolute inset-0">
      {cloud.length > 0 && (
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          {cloud.map((p, i) => {
            const [x, y] = at(p[0], p[1]);
            return <circle key={i} cx={x} cy={y} r={5} fill={cloudColor} fillOpacity={0.55} />;
          })}
        </svg>
      )}
      {spots.map((s) => {
        const { left, top } = pct(s.at);
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSpot?.(s.id)}
            style={{ left: `${left.toFixed(2)}%`, top: `${top.toFixed(2)}%` }}
            aria-label={s.label}
            aria-pressed={s.active}
            // The list has the same choice for the keyboard.
            tabIndex={s.tone ? undefined : -1}
            className={cn(
              "pointer-events-auto absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-mono text-xs font-semibold leading-none tabular-nums shadow-[0_0_0_2px_var(--canvas)] transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
              s.tone ? TONE[s.tone] : "shadow-none",
              s.text ? "h-6 min-w-6 px-1.5" : s.tone ? "h-3.5 w-3.5 opacity-80" : "h-7 w-7",
              s.active && s.tone ? "z-10 outline outline-2 outline-offset-2 outline-[var(--text-primary)]" : "opacity-75 hover:opacity-100"
            )}
          >
            {s.text}
            {s.name && (
              <span
                aria-hidden
                className={cn(
                  "absolute whitespace-nowrap font-sans text-xs font-medium leading-none text-[var(--text-primary)] [text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]",
                  // At the top edge the name goes beside the bubble, or it would leave the map.
                  top >= 10 ? "bottom-full mb-0.5" : left < 70 ? "left-full ml-1" : "right-full mr-1"
                )}
              >
                {s.name}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
