"use client";

import type { RegionBalance } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { regionName, VERDICT_TEXT } from "./zone-list";

/** Height of the line over the map: the same with regions and with an opened position in it, so the map stays still. */
export const MAP_LINE = "h-[45px] border-b border-[var(--border)]";

/** "Rejon A 48%, Rejon B 80%" in one line over the map on a phone, where the list is a screen lower. */
export function ZoneRegionStrip({ regions, className }: { regions: readonly RegionBalance[]; className?: string }) {
  const t = useT();
  return (
    <ul
      aria-label={t("heatmaps.regions")}
      className={cn(
        MAP_LINE,
        // The right edge fades: the line goes on under the thumb.
        "flex items-center gap-x-4 overflow-x-auto whitespace-nowrap px-3 text-sm [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] [scrollbar-width:none] sm:px-5",
        className
      )}
    >
      {regions.map(
        (r) =>
          r.region !== "rest" && (
            <li key={r.region} className="shrink-0 last:pr-4">
              <span className="font-display font-semibold text-[var(--text-secondary)]">{regionName(t, r.region)}</span>{" "}
              <span className={cn("font-mono font-semibold tabular-nums", r.verdict && VERDICT_TEXT[r.verdict])}>{balanceText(r.wins, r.losses)}</span>
            </li>
          )
      )}
    </ul>
  );
}
