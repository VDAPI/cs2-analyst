"use client";

import { radarPoint } from "@/lib/team/play-map";
import type { RadarCrop } from "@/lib/studio/radar-crop";

/** A tap this close to a mark (screen pixels) means that mark. */
const REACH = 26;

/**
 * Tapping a mark on the map picks its entry. The nearest mark within a
 * finger's reach wins, so marks drawn close together need no buttons that
 * cover each other; the list next to the map is the way for the keyboard.
 */
export function MapPick({ map, crop, marks, onPick }: { map: string; crop: RadarCrop; marks: Array<{ id: string; at: [number, number] }>; onPick: (id: string) => void }) {
  const at = radarPoint(map);
  const nearest = (e: React.MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    let best: string | null = null;
    let bestD = REACH;
    for (const m of marks) {
      const p = at(m.at[0], m.at[1]);
      const d = Math.hypot(((p[0] - crop.x) / crop.w) * box.width - x, ((p[1] - crop.y) / crop.h) * box.height - y);
      if (d < bestD) {
        best = m.id;
        bestD = d;
      }
    }
    return best;
  };
  return (
    <div
      className="absolute inset-0"
      onMouseMove={(e) => {
        e.currentTarget.style.cursor = nearest(e) ? "pointer" : "";
      }}
      onClick={(e) => {
        const id = nearest(e);
        if (id) onPick(id);
      }}
    />
  );
}
