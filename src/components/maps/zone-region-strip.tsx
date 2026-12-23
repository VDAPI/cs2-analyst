"use client";

import type { RegionBalance } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { REGION_SHORT, VERDICT_TEXT } from "./zone-list";

/** "Rejony: A 48%, B 80%, Mid 72%" over the map on a phone, where the list is a screen lower. */
export function ZoneRegionStrip({ regions, className }: { regions: readonly RegionBalance[]; className?: string }) {
  const t = useT();
  return (
    <ul aria-label={t("heatmaps.regions")} className={cn("flex min-h-9 flex-wrap items-center gap-x-3.5 gap-y-0.5 border-b border-[var(--border)] px-3 py-1.5 text-sm sm:px-5", className)}>
      <li aria-hidden className="text-[13px] text-[var(--text-tertiary)]">{t("heatmaps.regionsShort")}</li>
      {regions.map(
        (r) =>
          r.region !== "rest" && (
            <li key={r.region} className="whitespace-nowrap">
              <span className="font-display font-semibold text-[var(--text-secondary)]">{REGION_SHORT[r.region]}</span>{" "}
              <span className={cn("font-mono font-semibold tabular-nums", r.verdict && VERDICT_TEXT[r.verdict])}>
                {balanceText(r.wins, r.losses)}
              </span>
            </li>
          )
      )}
    </ul>
  );
}
