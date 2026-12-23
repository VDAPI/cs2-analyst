import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { spreadMarks } from "@/lib/findings/deaths";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";
import type { DeathView } from "./situation-view";

/** The radar files are square, this many pixels a side. */
const RADAR_PX = 1024;
/** Closest two round badges may sit, radar pixels: one badge on a 330 px wide map. */
const MARK_GAP = 56;
/** Badges keep this far from the edge of the picture. */
const EDGE = 32;

/**
 * Where the player died, one badge a round in the colour of their side, with a
 * line to the killer of the one pointed at. Each badge opens its clip.
 */
export function DeathMap({
  deaths,
  mapConfig,
  crop,
  active,
  onActive,
  onWatch,
}: {
  deaths: DeathView[];
  mapConfig: RadarConfig;
  crop: RadarCrop;
  /** Key of the death pointed at, here or in the list. */
  active: string | null;
  onActive: (key: string | null) => void;
  onWatch: (key: string) => void;
}) {
  const t = useT();
  const toRadar = makeWorldToCanvas(mapConfig, RADAR_PX);
  const spots = deaths.map((d) => ({ at: toRadar(d.at.x, d.at.y, d.at.z), from: toRadar(d.from.x, d.from.y, d.from.z) }));
  const within = (v: number, from: number, size: number) => Math.min(Math.max(v, from + EDGE), from + size - EDGE);
  const badges = spreadMarks(spots.map((s) => s.at), MARK_GAP).map((p) => ({ x: within(p.x, crop.x, crop.w), y: within(p.y, crop.y, crop.h) }));
  const shown = deaths.findIndex((d) => d.key === active);
  const place = (p: { x: number; y: number }): React.CSSProperties => ({
    left: `${(((p.x - crop.x) / crop.w) * 100).toFixed(2)}%`,
    top: `${(((p.y - crop.y) / crop.h) * 100).toFixed(2)}%`,
  });

  return (
    <div className="grid min-w-0 grow place-items-center overflow-hidden bg-[var(--canvas)]">
      <div className="relative w-full max-w-[calc((100dvh-172px)*var(--ratio))]" style={{ aspectRatio: `${crop.w} / ${crop.h}`, "--ratio": (crop.w / crop.h).toFixed(4) } as React.CSSProperties}>
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <image href={mapConfig.radarImage} width={RADAR_PX} height={RADAR_PX} className="[filter:grayscale(1)_brightness(1.15)_contrast(1.05)]" />
          {shown >= 0 && (
            <g stroke="var(--mistake)" strokeWidth={2}>
              <path d={`M${spots[shown].from.x} ${spots[shown].from.y}L${spots[shown].at.x} ${spots[shown].at.y}`} vectorEffect="non-scaling-stroke" />
              <circle cx={spots[shown].from.x} cy={spots[shown].from.y} r={9} fill="var(--mistake)" stroke="var(--canvas)" />
            </g>
          )}
        </svg>
        {deaths.map((d, i) => (
          <button
            key={d.key}
            type="button"
            style={place(badges[i])}
            onClick={() => onWatch(d.key)}
            onPointerEnter={() => onActive(d.key)}
            onPointerLeave={() => onActive(null)}
            onFocus={() => onActive(d.key)}
            onBlur={() => onActive(null)}
            aria-label={t("raport.gora.dead.open", { round: d.round, time: d.time, name: d.killer })}
            className={cn(
              "absolute grid h-5 min-w-5 sm:h-6 sm:min-w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full px-1 font-mono text-xs font-bold sm:text-xs tabular-nums text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)] transition-transform duration-150 after:absolute after:-inset-1.5 focus-visible:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--text-primary)] focus-visible:outline-none",
              d.side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]",
              d.mistake && "shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--mistake)]",
              i === shown && "z-10 scale-125 shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--text-primary)]"
            )}
          >
            {d.round}
          </button>
        ))}
      </div>
    </div>
  );
}
