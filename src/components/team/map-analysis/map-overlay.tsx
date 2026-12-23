"use client";

import { cn } from "@/lib/utils/cn";
import { focusCrop, radarPoint, type XY } from "@/lib/team/play-map";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { ItemTone } from "@/lib/team/map-view";
import { freeLabels, type LabelSide } from "./labels";

export interface OverlaySpot {
  id: string;
  at: [number, number];
  label: string;
  /** The place's name; left out where it would cover something. */
  name?: string;
  /** After the open spot's name: "9:12". */
  text?: string;
  /** Without one the button is invisible: the mark is already on the map (grenades). */
  tone?: ItemTone;
  active: boolean;
}

const TONE: Record<ItemTone, string> = { good: "var(--good)", mistake: "var(--mistake)", even: "var(--text-secondary)", few: "var(--text-tertiary)" };

/** Radar pixels per screen pixel on a phone and on a desktop: the picture's usual widths. */
const SCALES = [
  { width: 350, className: "sm:hidden" },
  { width: 520, className: "max-sm:hidden" },
];

/** Under the marks of a whole-map `PlayMap`: where they stood in the other rounds, and each position with a balance as a dot. */
export function UnderMarks({ map, cloud, cloudColor, spots }: { map: string; cloud: Array<readonly [number, number]>; cloudColor: string; spots: OverlaySpot[] }) {
  const at = radarPoint(map);
  const px = focusCrop(map, []).w / 520;
  return (
    <>
      {cloud.map((p, i) => {
        const [x, y] = at(p[0], p[1]);
        return <circle key={i} cx={x} cy={y} r={5} fill={cloudColor} fillOpacity={0.45} />;
      })}
      {spots.map((s) => {
        if (!s.tone) return null;
        const [x, y] = at(s.at[0], s.at[1]);
        return s.active ? (
          <circle key={s.id} cx={x} cy={y} r={17 * px} fill={TONE[s.tone]} fillOpacity={0.2} stroke="var(--text-primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        ) : (
          <circle key={s.id} cx={x} cy={y} r={(s.tone === "few" ? 5 : 7) * px} fill={TONE[s.tone]} fillOpacity={0.75} stroke="var(--canvas)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        );
      })}
    </>
  );
}

const SIDE: Record<LabelSide, string> = {
  top: "-translate-x-1/2 -translate-y-full",
  bottom: "-translate-x-1/2",
  right: "-translate-y-1/2",
  left: "-translate-x-full -translate-y-1/2",
};

const SHADOW = "[text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]";

/**
 * On top of a whole-map `PlayMap`: buttons that pick a spot, their names where
 * there is room, and how many throws started where. Same crop as the map
 * below, so percentages line up.
 */
export function MapOverlay({ map, spots, busy, counts, onSpot }: { map: string; spots: OverlaySpot[]; /** World points no name may cover: line ends, crosses, callouts. */ busy: Array<readonly [number, number]>; counts: Array<{ from: [number, number]; to: [number, number]; text: string }>; onSpot: (id: string) => void }) {
  const at = radarPoint(map);
  const crop = focusCrop(map, []);
  const named = [...spots].filter((s) => s.name).sort((a, b) => Number(b.active) - Number(a.active) || a.name!.length - b.name!.length);
  return (
    <div className="pointer-events-none absolute inset-0">
      {spots.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onSpot(s.id)}
          style={place(crop, at(s.at[0], s.at[1]))}
          aria-label={s.label}
          aria-pressed={s.active}
          // The list has the same choice for the keyboard.
          tabIndex={s.tone ? undefined : -1}
          className="pointer-events-auto absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full hover:bg-[color-mix(in_srgb,var(--text-primary)_15%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        />
      ))}
      {SCALES.map(({ width, className }) => {
        const px = crop.w / width;
        const labels = named.map((s) => ({
          at: at(s.at[0], s.at[1]),
          w: ((s.name!.length + (s.active && s.text ? s.text.length + 1 : 0)) * 7.4 + 4) * px,
          h: 14 * px,
          r: (s.active ? 17 * (width / 520) : 7) * px,
        }));
        return freeLabels(labels, crop, busy.map(([x, y]) => at(x, y))).map((l, i) => {
          const s = named[i];
          return (
            l && (
              <span
                key={`${width}${s.id}`}
                aria-hidden
                style={place(crop, l.at)}
                className={cn("absolute whitespace-nowrap text-xs leading-none", SHADOW, SIDE[l.side], className, s.active ? "z-10 font-semibold text-[var(--text-primary)]" : "font-medium text-[var(--text-secondary)]")}
              >
                {s.name}
                {s.active && s.text && <span className="ml-1 font-mono tabular-nums">{s.text}</span>}
              </span>
            )
          );
        });
      })}
      {counts.map(({ from, to, text }, i) => {
        const [a, b] = [at(...from), at(...to)];
        // Thrown from next to the landing: the landing's own number is there.
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < crop.w * 0.12) return null;
        const edge = a[0] > crop.x + crop.w * 0.9;
        return (
          <span key={i} aria-hidden style={place(crop, a)} className={cn("absolute -translate-y-1/2 font-mono text-xs font-semibold leading-none tabular-nums text-[var(--text-primary)]", edge ? "-ml-1.5 -translate-x-full" : "ml-1.5", SHADOW)}>
            {text}
          </span>
        );
      })}
    </div>
  );
}

const place = (crop: RadarCrop, [x, y]: XY) => ({ left: `${(((x - crop.x) / crop.w) * 100).toFixed(2)}%`, top: `${(((y - crop.y) / crop.h) * 100).toFixed(2)}%` });
