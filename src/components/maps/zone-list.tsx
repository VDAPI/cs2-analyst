"use client";

import { MIN_DUELS, rankZones, winShare, type Balance, type ZoneBalance } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

const VERDICT_TEXT = { good: "text-[var(--good)]", bad: "text-[var(--mistake)]" } as const;
const VERDICT_FILL = { good: "bg-[var(--good)]", bad: "bg-[var(--mistake)]" } as const;

interface ZoneListProps {
  balance: Balance;
  hover: string | null;
  onHover: (place: string | null) => void;
  onPlace: (place: string) => void;
}

/** Every position with its duels: a share against the average, or just the count when there are few. */
export function ZoneList({ balance, hover, onHover, onPlace }: ZoneListProps) {
  const t = useT();
  const { enough, few } = rankZones(balance.zones);
  const off = balance.zones.find((z) => z.place === null);
  const widest = Math.max(0.01, ...enough.map((z) => Math.abs(winShare(z.wins, z.losses) - balance.mean)));
  const row = (z: ZoneBalance) => ({
    type: "button" as const,
    onClick: () => onPlace(z.place!),
    onPointerEnter: () => onHover(z.place),
    onPointerLeave: () => onHover(null),
    "aria-label": t("heatmaps.rowLabel", { zone: z.place!, wins: z.wins, losses: z.losses }),
  });

  return (
    <div>
      {enough.length > 0 && (
        <ul className="divide-y divide-[var(--divider)]">
          {enough.map((z) => {
            const share = winShare(z.wins, z.losses);
            const gap = ((share - balance.mean) / widest) * 50;
            return (
              <li key={z.place}>
                <button
                  {...row(z)}
                  className={cn(
                    "grid min-h-10 w-full grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3.25rem_4.25rem] items-center gap-2 px-3 text-left text-sm focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 pointer-coarse:min-h-11",
                    hover === z.place && "bg-[var(--surface-2)]"
                  )}
                >
                  <span className="truncate font-medium text-[var(--text-primary)]">{z.place}</span>
                  <span aria-hidden className="relative h-2.5">
                    <span
                      className={cn("absolute inset-y-0 rounded-[2px]", z.verdict ? VERDICT_FILL[z.verdict] : "bg-[var(--text-tertiary)]")}
                      style={{ [gap < 0 ? "right" : "left"]: "50%", width: `max(2px, ${Math.abs(gap).toFixed(1)}%)` }}
                    />
                    <span className="absolute -inset-y-1 left-1/2 w-px bg-[var(--text-secondary)]" />
                  </span>
                  <span className={cn("text-right font-mono text-[15px] font-semibold tabular-nums", z.verdict ? VERDICT_TEXT[z.verdict] : "text-[var(--text-primary)]")}>
                    {Math.round(share * 100)}%
                  </span>
                  <span className="text-right font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
                    {z.wins}–{z.losses}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {few.length > 0 && (
        <div className={cn(enough.length > 0 && "border-t border-[var(--border)]")}>
          <h3 className="px-3 pb-1 pt-3 text-[13px] font-normal text-[var(--text-tertiary)] sm:px-5">{t("heatmaps.under", { n: MIN_DUELS })}</h3>
          <ul className="grid grid-cols-2 gap-x-3 px-1.5 pb-2 sm:px-3.5">
            {few.map((z) => (
              <li key={z.place}>
                <button
                  {...row(z)}
                  className={cn(
                    "flex min-h-9 w-full items-center justify-between gap-2 rounded px-1.5 text-left text-sm focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11",
                    hover === z.place && "bg-[var(--surface-2)]"
                  )}
                >
                  <span className="truncate text-[var(--text-secondary)]">{z.place}</span>
                  <span className="font-mono text-[13px] tabular-nums text-[var(--text-primary)]">
                    {z.wins}–{z.losses}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {off && (
        <p className="flex justify-between border-t border-[var(--divider)] px-3 py-2 text-[13px] text-[var(--text-tertiary)] sm:px-5">
          {t("heatmaps.offZones")}
          <span className="font-mono tabular-nums">
            {off.wins}–{off.losses}
          </span>
        </p>
      )}
    </div>
  );
}
