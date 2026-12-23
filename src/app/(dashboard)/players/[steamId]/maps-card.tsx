"use client";

import { useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/studio";
import { Badge, InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";

interface MapEntry {
  map: string;
  name: string;
  /** Wins and losses, "3:1". */
  record: string;
  rating: string;
  mark: "best" | "worst" | null;
  positions: Array<{ side: "CT" | "T"; place: string; kills: number; deaths: number }>;
  /** Kills and deaths outside the listed places, so the list adds up. */
  others: { kills: number; deaths: number };
  /** Radar pixels (1024 a side) where the player stood at a kill or a death. */
  spots: Array<{ x: number; y: number; kill: boolean; round: number; /** Who killed the player. */ other: string | null; href: string }>;
  radar: string | null;
  crop: RadarCrop;
}

/** Results per map; the picked map with every kill and death on it, and its most used positions. */
export function MapsPanel({ maps }: { maps: MapEntry[] }) {
  const t = useT();
  const [picked, setPicked] = useState(maps[0].map);
  const map = maps.find((m) => m.map === picked) ?? maps[0];
  const single = maps.length === 1;
  const head = "flex h-7 items-center gap-2 text-xs text-[var(--text-tertiary)]";
  return (
    <Panel
      id="gracz.mapy"
      title={single ? t("raport.gracz.positions") : t("raport.gracz.maps")}
      summary={`${maps[0].name} ${maps[0].rating}`}
      bodyClassName="gap-y-3 px-3 pb-3 pt-2 sm:px-5"
      actions={
        map.spots.length > 0 && (
          <span className="ml-auto flex items-center gap-3 text-[13px] text-[var(--text-secondary)]">
            <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.spotInfo")}</InfoPopover>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--good)]" />{t("raport.gracz.killed")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--text-secondary)]" />{t("raport.gracz.died")}</span>
          </span>
        )
      }
    >
      {!single && (
        <div className="min-w-0">
          <div className={head}>
            <span className="flex-1">{t("raport.gracz.map")}</span>
            <span title={t("raport.gracz.recordTitle")}>{t("raport.gracz.record")}</span>
            <span className="w-12 text-right">{t("raport.gracz.rating")}</span>
          </div>
          {maps.map((m) => (
            <button
              key={m.map}
              type="button"
              aria-pressed={m.map === map.map}
              onClick={() => setPicked(m.map)}
              className="-mx-2 flex h-11 w-[calc(100%+16px)] items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-pressed:bg-[var(--surface-3)] md:h-10"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">
                {m.name}
                {m.mark && (
                  <span
                    title={t(`raport.gracz.${m.mark}`)}
                    className={cn("ml-1.5 text-xs", m.mark === "best" ? "text-[var(--good)]" : "text-[var(--mistake)]")}
                  >
                    <span aria-hidden>{m.mark === "best" ? "▲" : "▼"}</span>
                    <span className="sr-only">{t(`raport.gracz.${m.mark}`)}</span>
                  </span>
                )}
              </span>
              <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)]">{m.record}</span>
              <span className="w-12 text-right font-mono text-[15px] font-semibold tabular-nums">{m.rating}</span>
            </button>
          ))}
        </div>
      )}
      {map.radar && map.spots.length > 0 && (
        <svg viewBox={`${map.crop.x} ${map.crop.y} ${map.crop.w} ${map.crop.h}`} role="group" aria-label={t("raport.gracz.spots", { map: map.name })} className="max-h-[340px] lg:max-h-[280px] w-full rounded-md bg-[var(--canvas)]">
          <image href={map.radar} width={1024} height={1024} opacity={0.8} className="[filter:grayscale(1)]" />
          {map.spots.map((p, i) => (
            // Hundreds of dots would be hundreds of tab stops; the keyboard has the match reports.
            <Link key={i} href={p.href} tabIndex={-1} className="group/spot outline-none">
              <title>{p.kill ? t("raport.gracz.spotKill", { n: p.round }) : t("raport.gracz.spotDeath", { n: p.round, name: p.other ?? "" })}</title>
              <circle cx={p.x} cy={p.y} r={30} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={14} fill={p.kill ? "var(--good)" : "var(--text-secondary)"} stroke="var(--canvas)" strokeWidth={4} className="group-hover/spot:stroke-[var(--accent)] group-hover/spot:[stroke-width:8]" />
            </Link>
          ))}
        </svg>
      )}
      <div className="min-w-0">
        <div className={head}>
          <h3 className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">{map.name}</h3>
          <span>K/D</span>
        </div>
        <ul className="gap-x-8 sm:columns-2">
          {map.positions.map((p) => (
            <li key={`${p.side}${p.place}`} className="flex h-9 items-center gap-2 break-inside-avoid border-b border-[var(--border)] text-sm">
              <Badge variant={p.side === "CT" ? "ct" : "t"} className="w-7 justify-center px-0">{p.side}</Badge>
              <span className="min-w-0 flex-1 truncate">{p.place}</span>
              <span className="font-mono text-sm font-semibold tabular-nums">{p.kills}/{p.deaths}</span>
            </li>
          ))}
          {map.positions.length > 0 && map.others.kills + map.others.deaths > 0 && (
            <li className="flex h-9 items-center gap-2 break-inside-avoid border-b border-[var(--border)] text-sm text-[var(--text-secondary)]">
              <span className="min-w-0 flex-1 truncate">{t("raport.gracz.otherPlaces")}</span>
              <span className="font-mono text-sm tabular-nums">{map.others.kills}/{map.others.deaths}</span>
            </li>
          )}
        </ul>
        {map.positions.length === 0 && <p className="py-2 text-[13px] text-[var(--text-tertiary)]">{t("raport.gracz.noPlaces")}</p>}
      </div>
    </Panel>
  );
}
