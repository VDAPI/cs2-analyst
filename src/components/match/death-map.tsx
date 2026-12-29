import { floorLabelAt, floorOf, makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { spreadMarks } from "@/lib/findings/deaths";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";

/** The radar files are square, this many pixels a side. */
const RADAR_PX = 1024;
/** Closest two round badges may sit, screen pixels: a badge and its dark ring, on a phone and from 640 px up. */
const MARK_GAP = 22;
const MARK_GAP_WIDE = 28;
/** Width of the map on a 360 px phone. */
const PHONE_MAP_PX = 318;
/** A tap this close to a badge opens it: badges are smaller than a finger. */
const TAP_PX = 22;
/** Badges keep this far from the edge of the picture. */
const EDGE = 32;
/** A badge moved further than this from its spot gets a pointer back to it, radar pixels. */
const MOVED = 22;
/** Size of a bombsite's letter, radar pixels. */
const SITE_PX = 64;
/** Where a letter may move to, nearest first: up to one letter away in eight directions. */
const SITE_STEPS = [0, 0.25, 0.5, 0.75, 1].flatMap((r) =>
  Array.from({ length: r === 0 ? 1 : 8 }, (_, i) => ({ x: r * SITE_PX * Math.sin((i * Math.PI) / 4), y: -r * SITE_PX * Math.cos((i * Math.PI) / 4) }))
);
/** Up to this many deaths every one shows where it came from; more would be a net of lines. */
const MAX_LINES = 9;

const SIDE = { CT: "var(--ct-blue)", T: "var(--t-gold)" } as const;

interface Position {
  x: number;
  y: number;
  /** Picks the floor on Nuke and Vertigo. */
  z?: number;
}

/** One death on the map; a row of any screen's own list will do. */
export interface MapDeath {
  key: string;
  /** Written on the badge. */
  round: number;
  time: string;
  killer: string;
  /** The victim's side. */
  side: "CT" | "T";
  at: Position;
  from: Position;
  /** A costly mistake led to it: red ring. */
  mistake: string | null;
}

/**
 * Where the player died, one badge a round in the colour of their side, with a
 * line to the killer of the one pointed at. A few picked deaths (`picked`)
 * stay bright and all show their lines; the others fade. Each badge opens its clip.
 */
export function DeathMap({
  deaths,
  mapConfig,
  crop,
  picked,
  active,
  height = 480,
  onActive,
  onWatch,
  className,
}: {
  deaths: MapDeath[];
  mapConfig: RadarConfig;
  crop: RadarCrop;
  /** Keys to keep bright; null = all of them. */
  picked: ReadonlySet<string> | null;
  /** Key of the death pointed at, here or in the list. */
  active: string | null;
  /** Tallest the map gets, screen pixels. */
  height?: number;
  onActive: (key: string | null) => void;
  onWatch: (key: string) => void;
  className?: string;
}) {
  const t = useT();
  const toRadar = makeWorldToCanvas(mapConfig, RADAR_PX);
  // Whole pixels: the server and the browser must write the same numbers.
  const within = (v: number, from: number, size: number) => Math.round(Math.min(Math.max(v, from + EDGE), from + size - EDGE));
  const spotOf = (p: Position) => {
    const { x, y } = toRadar(p.x, p.y, p.z);
    return { x: Math.round(x), y: Math.round(y) };
  };
  const spots = deaths.map((d) => ({
    at: spotOf(d.at),
    from: spotOf(d.from),
    // Shot from the other floor: the two are drawn next to each other, so the line crosses half the picture.
    floors: floorOf(mapConfig, d.at.z) !== floorOf(mapConfig, d.from.z),
  }));
  const badgesAt = (gap: number) => {
    let out = spots.map((s) => s.at);
    // Pushed off the picture and back in, two badges may meet again: a few rounds settle it.
    for (let i = 0; i < 4; i++) out = spreadMarks(out, gap).map((p) => ({ x: within(p.x, crop.x, crop.w), y: within(p.y, crop.y, crop.h) }));
    return out;
  };
  // The same badge covers more of a phone's map, so it needs more room there.
  const phone = badgesAt((MARK_GAP * crop.w) / PHONE_MAP_PX);
  const wide = badgesAt((MARK_GAP_WIDE * crop.h) / height);
  const left = (x: number) => `${(((x - crop.x) / crop.w) * 100).toFixed(2)}%`;
  const top = (y: number) => `${(((y - crop.y) / crop.h) * 100).toFixed(2)}%`;
  const place = (p: { x: number; y: number }): React.CSSProperties => ({ left: left(p.x), top: top(p.y) });
  const isPicked = (d: MapDeath) => picked == null || picked.has(d.key);
  const few = deaths.filter(isPicked).length <= MAX_LINES;
  const shown = deaths.findIndex((d) => d.key === active);
  const foe = shown >= 0 ? spots[shown].from : null;
  const floorLabel = floorLabelAt(mapConfig);

  /** A and B at their bombsites, moved as little as it takes when a badge would cover the letter. */
  const letters = (badges: { x: number; y: number }[]) =>
    Object.entries(mapConfig.sites ?? {}).map(([letter, c]) => {
      const { x, y } = spotOf(c);
      const free = (p: { x: number; y: number }) => badges.every((b) => Math.hypot(b.x - p.x, b.y - p.y) >= SITE_PX * 0.8);
      const at = SITE_STEPS.map((s) => ({ x: x + s.x, y: y + s.y })).find(free) ?? { x, y };
      return (
        <text key={letter} x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" fontSize={SITE_PX} className="fill-[var(--text-primary)] font-display font-bold" opacity={0.4}>
          {letter}
        </text>
      );
    });

  const lines = (badges: { x: number; y: number }[]) =>
    deaths.map((d, i) => {
      const on = i === shown;
      const { at, from, floors } = spots[i];
      if (!on && !(few && isPicked(d))) {
        if (Math.hypot(badges[i].x - at.x, badges[i].y - at.y) < MOVED) return null;
        return (
          <g key={d.key} opacity={isPicked(d) ? 0.9 : 0.2}>
            <path d={`M${at.x} ${at.y}L${badges[i].x} ${badges[i].y}`} stroke={SIDE[d.side]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            <circle cx={at.x} cy={at.y} r={5} fill={SIDE[d.side]} />
          </g>
        );
      }
      const colour = SIDE[d.side === "CT" ? "T" : "CT"];
      return (
        <g key={d.key} opacity={on || shown < 0 ? 1 : 0.35} className="transition-opacity duration-150">
          <path
            d={`M${from.x} ${from.y}L${at.x} ${at.y}L${badges[i].x} ${badges[i].y}`}
            fill="none"
            stroke={colour}
            strokeOpacity={on ? 1 : 0.7}
            strokeWidth={on ? 2.5 : 1.5}
            strokeDasharray={floors ? "4 5" : undefined}
            vectorEffect="non-scaling-stroke"
          />
          <circle cx={from.x} cy={from.y} r={on ? 10 : 7} fill={colour} stroke="var(--canvas)" strokeWidth={3} />
        </g>
      );
    });

  /** The badge nearest to a tap that missed them all. */
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    const near = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")]
      .map((el) => {
        const box = el.getBoundingClientRect();
        return { el, d: Math.hypot(box.x + box.width / 2 - e.clientX, box.y + box.height / 2 - e.clientY) };
      })
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d <= TAP_PX) near.el.click();
  };

  return (
    <div className={cn("grid min-w-0 place-items-center overflow-hidden bg-[var(--canvas)]", className)}>
      <div
        role="group"
        aria-label={t("raport.smierci.map")}
        className="relative w-full"
        style={{ aspectRatio: `${crop.w} / ${crop.h}`, maxWidth: Math.round((height * crop.w) / crop.h) }}
        onClick={tap}
      >
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <image href={mapConfig.radarImage} width={RADAR_PX} height={RADAR_PX} />
          <g className="sm:hidden">{letters(phone)}{lines(phone)}</g>
          <g className="hidden sm:block">{letters(wide)}{lines(wide)}</g>
        </svg>
        {floorLabel && (
          <span style={place(floorLabel)} className="absolute -translate-y-full whitespace-nowrap font-display text-xs font-semibold leading-none text-[var(--text-secondary)]">
            ▼ {t("calloutMap.lower")}
          </span>
        )}
        {deaths.map((d, i) => {
          const off = !isPicked(d);
          return (
            <button
              key={d.key}
              type="button"
              style={{ "--x": left(phone[i].x), "--y": top(phone[i].y), "--wx": left(wide[i].x), "--wy": top(wide[i].y) } as React.CSSProperties}
              disabled={off}
              onClick={() => onWatch(d.key)}
              onPointerEnter={(e) => e.pointerType === "mouse" && onActive(d.key)}
              onPointerLeave={() => onActive(null)}
              onFocus={() => onActive(d.key)}
              onBlur={() => onActive(null)}
              aria-label={t("raport.smierci.open", { round: d.round, time: d.time, name: d.killer })}
              className={cn(
                "absolute left-[var(--x)] top-[var(--y)] grid h-5 min-w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full px-0.5 font-mono text-xs font-bold tabular-nums text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)] transition-[opacity,transform] duration-150 after:absolute after:-inset-1.5 focus-visible:outline-none motion-reduce:transition-none sm:left-[var(--wx)] sm:top-[var(--wy)] sm:h-6 sm:min-w-6",
                d.side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]",
                d.mistake && "shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--mistake)]",
                off && "opacity-20",
                i === shown && "z-10 scale-125 shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--text-primary)]"
              )}
            >
              {d.round}
            </button>
          );
        })}
        {foe && (
          <span
            style={place(foe)}
            className={cn(
              "pointer-events-none absolute z-20 max-w-40 truncate rounded bg-[var(--canvas)] px-1.5 py-1 text-xs font-semibold leading-none ring-1 ring-[var(--border-hover)]",
              foe.y > crop.y + 60 ? "-translate-y-[calc(100%+8px)]" : "translate-y-2.5",
              foe.x < crop.x + crop.w * 0.2 ? "" : foe.x > crop.x + crop.w * 0.8 ? "-translate-x-full" : "-translate-x-1/2"
            )}
          >
            {deaths[shown].killer}
          </span>
        )}
      </div>
    </div>
  );
}
