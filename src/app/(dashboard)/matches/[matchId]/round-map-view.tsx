"use client";

import { useRef, type PointerEvent } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import type { RoundEvent } from "@/lib/match/overview";
import { freeCorner, type KillSpot, type RoundMapView } from "@/lib/match/round-map";
import { cn } from "@/lib/utils/cn";
import type { Side } from "@/lib/utils/sideSplit";

export type KillEvent = Extract<RoundEvent, { kind: "kill" }>;
export interface MapKill extends KillSpot {
  event: KillEvent;
  /** The moment in the 2D replay; null when the round has none. */
  href: string | null;
}

const RADAR_PX = 1024;
/** Share of the picture the key covers, with some air: 150 x 30 px of a phone's 360 x 248. */
const KEY_SIZE = [0.44, 0.17] as const;
const colour = (side: Side | null) => (side === "CT" ? "var(--ct-blue)" : side === "T" ? "var(--t-gold)" : "var(--text-secondary)");

/** Numbered deaths of a round, each with a line from the killer. `lit` stands out, the rest steps back. */
export function RoundMap({
  view: { crop, plant },
  kills,
  radarImage,
  floorLabel,
  lit,
  onPoint,
  label,
}: {
  view: RoundMapView;
  kills: MapKill[];
  radarImage: string;
  floorLabel: { x: number; y: number } | null;
  /** Numbers of the kills to show; null = all the same. */
  lit: ReadonlySet<number> | null;
  onPoint: (nr: number | null) => void;
  label: string;
}) {
  const t = useT();
  /** Under a finger there is no pointing: the first tap shows the kill, the second opens it. */
  const firstTap = useRef(false);
  const place = ([x, y]: readonly [number, number]) => ({
    left: `${(((x - crop.x) / crop.w) * 100).toFixed(2)}%`,
    top: `${(((y - crop.y) / crop.h) * 100).toFixed(2)}%`,
  });
  const inside = (x: number, y: number) => x > crop.x && x < crop.x + crop.w * 0.85 && y > crop.y + crop.h * 0.05 && y < crop.y + crop.h;
  const single = lit?.size === 1;
  const corner = freeCorner(crop, [...kills.flatMap((k) => (k.from ? [k.mark, k.from] : [k.mark])), ...(plant ? [plant] : []), ...(floorLabel ? [[floorLabel.x, floorLabel.y] as const] : [])], KEY_SIZE);

  return (
    <div role="group" aria-label={label} className="relative w-full overflow-hidden bg-[var(--canvas)]" style={{ aspectRatio: `${crop.w} / ${crop.h}` }}>
      <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <image href={radarImage} width={RADAR_PX} height={RADAR_PX} />
        {kills.map((k) => {
          const on = lit?.has(k.nr);
          return (
            k.from && (
              <g key={k.nr} opacity={lit ? (on ? 1 : 0.12) : 0.6} className="transition-opacity duration-150 motion-reduce:transition-none">
                <path d={`M${k.from}L${k.to}`} stroke={colour(k.event.attacker?.side ?? null)} strokeWidth={on ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" />
                <circle cx={k.from[0]} cy={k.from[1]} r={crop.w * 0.0095} fill={colour(k.event.attacker?.side ?? null)} stroke="var(--canvas)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </g>
            )
          );
        })}
      </svg>
      {floorLabel && inside(floorLabel.x, floorLabel.y) && (
        <span style={place([floorLabel.x, floorLabel.y])} className="absolute -translate-y-full whitespace-nowrap font-display text-xs font-semibold leading-none text-[var(--text-secondary)]">
          ▼ {t("calloutMap.lower")}
        </span>
      )}
      {/* Reads like the drawing itself: the line runs from the shooter to the death. */}
      <p
        className={cn(
          "pointer-events-none absolute flex items-center gap-1 bg-[color-mix(in_srgb,var(--canvas)_78%,transparent)] px-2 text-xs leading-5 text-[var(--text-secondary)]",
          corner.bottom ? "bottom-0" : "top-0",
          corner.right ? "right-0 rounded-l-md" : "left-0 rounded-r-md"
        )}
      >
        {t("raport.mecz.shooter")}
        <span aria-hidden className="flex items-center">
          <span className="h-[7px] w-[7px] rounded-full bg-current" />
          <span className="h-px w-2.5 bg-current" />
          <span className="h-3 w-3 rounded-full bg-current" />
        </span>
        {t("raport.mecz.death")}
      </p>
      {plant && (
        <span
          style={place(plant)}
          className={cn(
            "absolute grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-sm bg-[var(--t-gold)] font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]",
            lit && "opacity-35"
          )}
        >
          C4
        </span>
      )}
      {kills.map((k) => {
        const on = lit?.has(k.nr);
        const className = cn(
          "absolute grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-mono text-xs font-bold tabular-nums text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)] transition-opacity duration-150 after:absolute after:-inset-2.5 focus-visible:outline-none motion-reduce:transition-none",
          lit && !on && "opacity-30",
          on && "z-10 shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--text-primary)]"
        );
        const style = { ...place(k.mark), background: colour(k.event.victim.side) };
        const point = {
          onPointerEnter: (e: PointerEvent) => e.pointerType !== "touch" && onPoint(k.nr),
          onPointerLeave: (e: PointerEvent) => e.pointerType !== "touch" && onPoint(null),
        };
        return k.href ? (
          <Link
            key={k.nr}
            prefetch={false}
            href={k.href}
            style={style}
            className={className}
            aria-label={t("raport.mecz.mapKill", { n: k.nr, attacker: k.event.attacker?.name ?? "", victim: k.event.victim.name })}
            {...point}
            onPointerDown={(e) => {
              firstTap.current = e.pointerType === "touch" && !(single && on);
            }}
            onFocus={() => onPoint(k.nr)}
            onBlur={() => onPoint(null)}
            onClick={(e) => {
              if (!firstTap.current) return;
              firstTap.current = false;
              e.preventDefault();
              onPoint(k.nr);
            }}
          >
            {k.nr}
          </Link>
        ) : (
          <span key={k.nr} style={style} className={className} {...point}>
            {k.nr}
          </span>
        );
      })}
      {single &&
        kills
          .filter((k) => lit?.has(k.nr))
          .flatMap((k) => {
            // Each name on the side away from the other player, so the line between them stays clear.
            const right = !k.from || k.mark[0] >= k.from[0];
            return [
              { actor: k.event.victim, at: k.mark, right, off: 17 },
              ...(k.from && k.event.attacker ? [{ actor: k.event.attacker, at: k.from, right: !right, off: 8 }] : []),
            ];
          })
          .map(({ actor, at, right, off }) => {
            const share = (at[0] - crop.x) / crop.w;
            // No room towards that edge: under the mark instead.
            const under = right ? share > 0.76 : share < 0.24;
            const x = under ? (right ? "-85%" : "-15%") : right ? `${off}px` : `calc(-100% - ${off}px)`;
            return (
              <span
                key={actor.steamId}
                aria-hidden
                style={{ ...place(at), color: colour(actor.side), translate: `${x} ${under ? `${off - 3}px` : "-50%"}` }}
                className="pointer-events-none absolute z-20 max-w-[45%] truncate whitespace-nowrap rounded-sm bg-[color-mix(in_srgb,var(--canvas)_78%,transparent)] px-1 text-xs font-semibold leading-4"
              >
                {actor.name}
              </span>
            );
          })}
    </div>
  );
}
