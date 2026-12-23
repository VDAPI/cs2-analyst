"use client";

import { useState } from "react";
import { Badge, Card } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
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
}

/** Results per map; the picked map's most used positions next to them. */
export function MapsCard({ maps, className }: { maps: MapEntry[]; className?: string }) {
  const t = useT();
  const [picked, setPicked] = useState(maps[0].map);
  const map = maps.find((m) => m.map === picked) ?? maps[0];
  const single = maps.length === 1;
  const head = "flex h-7 items-center gap-2 text-xs text-[var(--text-tertiary)]";
  return (
    <Card className={cn("grid gap-x-5 gap-y-3 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]", single && "sm:grid-cols-1", className)}>
      {!single && (
        <div className="min-w-0">
          <div className={head}>
            <h2 className="flex-1 font-display text-base font-semibold text-[var(--text-primary)]">{t("raport.gracz.maps")}</h2>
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
                    className={cn("ml-1.5 text-[10px]", m.mark === "best" ? "text-[var(--good)]" : "text-[var(--mistake)]")}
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
      <div className="min-w-0">
        <div className={head}>
          {single ? (
            <h2 className="flex-1 font-display text-base font-semibold text-[var(--text-primary)]">
              {t("raport.gracz.positions")} {map.name}
            </h2>
          ) : (
            <h3 className="min-w-0 flex-1 truncate">
              {t("raport.gracz.positions")} <span className="font-semibold text-[var(--text-primary)]">{map.name}</span>
            </h3>
          )}
          <span>K/D</span>
        </div>
        <ul>
          {map.positions.map((p) => (
            <li key={`${p.side}${p.place}`} className="flex h-9 items-center gap-2 border-t border-[var(--border)] text-sm first:border-0">
              <Badge variant={p.side === "CT" ? "ct" : "t"} className="w-7 justify-center px-0">{p.side}</Badge>
              <span className="min-w-0 flex-1 truncate">{p.place}</span>
              <span className="font-mono text-sm font-semibold tabular-nums">{p.kills}/{p.deaths}</span>
            </li>
          ))}
          {map.positions.length > 0 && map.others.kills + map.others.deaths > 0 && (
            <li className="flex h-9 items-center gap-2 border-t border-[var(--border)] text-sm text-[var(--text-secondary)]">
              <span className="min-w-0 flex-1 truncate">{t("raport.gracz.otherPlaces")}</span>
              <span className="font-mono text-sm tabular-nums">{map.others.kills}/{map.others.deaths}</span>
            </li>
          )}
        </ul>
        {map.positions.length === 0 && <p className="py-2 text-[13px] text-[var(--text-tertiary)]">{t("raport.gracz.noPlaces")}</p>}
      </div>
    </Card>
  );
}
