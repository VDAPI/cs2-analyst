import type { Point3 } from "@/lib/analysis/utility";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { cn } from "@/lib/utils/cn";
import { middlePoint, type UtilityEvent } from "./utility-targets";

const RADAR = 1024;
/** Smallest piece of the radar shown (its pixels), so there is always something to recognise. */
const MIN_SIDE = 150;

/** The way a grenade flew on a scrap of the radar: from the dot to the ring. For throws whose two callouts say too little. */
export function MiniPath({ events, mapConfig, className }: { events: readonly UtilityEvent[]; mapConfig: RadarConfig | null; className?: string }) {
  const known = events.flatMap((e) => (e.from ? [e.from] : []));
  if (!mapConfig || known.length === 0) return null;
  const project = makeWorldToCanvas(mapConfig, RADAR);
  const px = (p: Point3) => project(p.x, p.y, p.z);
  const from = px(middlePoint(known));
  const to = px(middlePoint(events.map((e) => e.land)));
  const side = Math.max(MIN_SIDE, Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) * 1.5);
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const r = side * 0.1;
  return (
    <svg
      aria-hidden
      viewBox={`${(from.x + to.x - side) / 2} ${(from.y + to.y - side) / 2} ${side} ${side}`}
      className={cn("shrink-0 rounded-md bg-[var(--canvas)]", className)}
    >
      <image href={mapConfig.radarImage} width={RADAR} height={RADAR} />
      <g fill="none" stroke="var(--text-primary)" strokeWidth={side * 0.045}>
        <path d={`M${from.x} ${from.y}L${to.x - ((to.x - from.x) / len) * r} ${to.y - ((to.y - from.y) / len) * r}`} />
        <circle cx={to.x} cy={to.y} r={r} />
      </g>
      <circle cx={from.x} cy={from.y} r={side * 0.07} fill="var(--accent)" />
    </svg>
  );
}
