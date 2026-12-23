"use client";

import type { RegionBalance } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { REGION_SHORT, regionName, VERDICT_TEXT } from "./zone-list";

/** Height of the line over the map: the same with regions and with an opened position in it, so the map stays still. */
export const MAP_LINE = "h-[45px] border-b border-[var(--border)]";

/** "Rejony | A 50% | B 65%" in one line over the map on a phone, where the list is a screen lower. The caption tells them from the positions on the map. */
export function ZoneRegionStrip({ regions, className }: { regions: readonly RegionBalance[]; className?: string }) {
  const t = useT();
  return (
    <div className={cn(MAP_LINE, "flex items-center overflow-x-auto whitespace-nowrap pl-3 [scrollbar-width:none] sm:pl-5", className)}>
      <span aria-hidden className="shrink-0 pr-3 text-xs text-[var(--text-secondary)]">
        {t("heatmaps.regionsShort")}
      </span>
      <ul aria-label={t("heatmaps.regions")} className="flex h-full grow">
        {regions.map(
          (r) =>
            r.region !== "rest" && (
              <li key={r.region} className="flex shrink-0 grow flex-col items-center justify-center border-l border-[var(--border)] px-1.5 text-center leading-tight">
                <span aria-hidden className="font-display text-xs font-semibold text-[var(--text-secondary)]">
                  {REGION_SHORT[r.region]}
                </span>
                <span className="sr-only">{regionName(t, r.region)} </span>
                <span className={cn("font-mono text-sm font-semibold tabular-nums leading-tight", r.verdict && VERDICT_TEXT[r.verdict])}>{balanceText(r.wins, r.losses)}</span>
              </li>
            )
        )}
      </ul>
    </div>
  );
}
