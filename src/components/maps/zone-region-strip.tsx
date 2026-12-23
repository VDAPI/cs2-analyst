"use client";

import { regionBalance, type Balance, type Region } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { REGION_NAME, VERDICT_TEXT } from "./zone-list";

/** "A 14–15, B 12–3, Mid 13–5" over the map on a phone, where the list is a screen lower. */
export function ZoneRegionStrip({ balance, regions, className }: { balance: Balance; regions: Readonly<Record<string, Region>>; className?: string }) {
  const t = useT();
  return (
    <ul aria-label={t("heatmaps.regions")} className={cn("flex min-h-9 items-center justify-between gap-x-3 border-b border-[var(--border)] px-3 text-sm sm:px-5", className)}>
      {regionBalance(balance, regions).map(
        (r) =>
          r.region !== "rest" && (
            <li key={r.region} className="whitespace-nowrap">
              <span aria-hidden className="font-display font-semibold text-[var(--text-secondary)]">{r.region === "mid" ? t(REGION_NAME.mid) : r.region}</span>
              <span className="sr-only">{t(REGION_NAME[r.region])}</span>{" "}
              <span className={cn("font-mono font-semibold tabular-nums", r.verdict && VERDICT_TEXT[r.verdict])}>
                {r.wins}–{r.losses}
              </span>
            </li>
          )
      )}
    </ul>
  );
}
