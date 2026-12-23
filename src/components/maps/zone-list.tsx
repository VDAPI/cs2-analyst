"use client";

import { ChevronDown } from "lucide-react";
import { MIN_DUELS, rankZones, regionBalance, winShare, type Balance, type Region, type ZoneBalance, type ZoneVerdict } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export const VERDICT_TEXT = { good: "text-[var(--good)]", bad: "text-[var(--mistake)]" } as const;
const VERDICT_FILL = { good: "bg-[var(--good)]", bad: "bg-[var(--mistake)]" } as const;
export const REGION_NAME = { A: "heatmaps.regionA", B: "heatmaps.regionB", mid: "heatmaps.regionMid", rest: "heatmaps.regionRest" } as const;

/** Gap to the average that fills half of the bar, the same on every screen: 4 pp has to look like 4 pp. */
export const BAR_GAP = 0.3;

interface ZoneListProps {
  balance: Balance;
  /** Part of the map per position; null = the map isn't split, one plain list. */
  regions: Readonly<Record<string, Region>> | null;
  shut: ReadonlySet<Region>;
  onToggle: (region: Region) => void;
  hover: string | null;
  onHover: (place: string | null) => void;
  onPlace: (place: string) => void;
}

/** Duels per part of the map, and inside it per position: a share against the average, or just the count when there are few. */
export function ZoneList({ regions, shut, onToggle, ...list }: ZoneListProps) {
  const t = useT();
  if (!regions) return <Positions zones={list.balance.zones} {...list} />;
  return (
    <ul>
      {regionBalance(list.balance, regions).map((r) => {
        const open = !shut.has(r.region);
        const id = `heatmaps-region-${r.region}`;
        return (
          <li key={r.region} className="border-b border-[var(--border)] last:border-b-0">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => onToggle(r.region)}
              className={cn(ROW, "min-h-11 font-semibold hover:bg-[var(--surface-2)]")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150", !open && "-rotate-90")} />
                <span className="truncate">{t(REGION_NAME[r.region])}</span>
              </span>
              <Numbers z={r} mean={list.balance.mean} />
            </button>
            <div id={id} hidden={!open} className="pb-1.5">
              {open && <Positions zones={r.zones} nested {...list} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const ROW =
  "grid w-full grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3.25rem_4.25rem] items-center gap-2 px-3 text-left text-sm text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5";

/** Bar, share and count; the bar and the share only from MIN_DUELS duels. */
function Numbers({ z, mean }: { z: { wins: number; losses: number; verdict: ZoneVerdict }; mean: number }) {
  const enough = z.wins + z.losses >= MIN_DUELS;
  const gap = Math.max(-1, Math.min(1, (winShare(z.wins, z.losses) - mean) / BAR_GAP)) * 50;
  return (
    <>
      {enough ? (
        <span aria-hidden className="relative h-2.5">
          <span
            className={cn("absolute inset-y-0 rounded-[2px]", z.verdict ? VERDICT_FILL[z.verdict] : "bg-[var(--text-tertiary)]")}
            style={{ [gap < 0 ? "right" : "left"]: "50%", width: `max(2px, ${Math.abs(gap).toFixed(1)}%)` }}
          />
          <span className="absolute -inset-y-1 left-1/2 w-px bg-[var(--text-secondary)]" />
        </span>
      ) : (
        <span />
      )}
      <span className={cn("text-right font-mono text-[15px] font-semibold tabular-nums", z.verdict && VERDICT_TEXT[z.verdict])}>{enough && balanceText(z.wins, z.losses)}</span>
      <span className="text-right font-mono text-[13px] font-normal tabular-nums text-[var(--text-secondary)]">
        {z.wins}–{z.losses}
      </span>
    </>
  );
}

interface PositionsProps extends Pick<ZoneListProps, "balance" | "hover" | "onHover" | "onPlace"> {
  zones: ZoneBalance[];
  /** Inside a region: indented, and the region already separates them. */
  nested?: boolean;
}

function Positions({ zones, nested, balance, hover, onHover, onPlace }: PositionsProps) {
  const t = useT();
  const { enough, few } = rankZones(zones);
  const off = zones.find((z) => z.place === null);
  const row = (z: ZoneBalance) => ({
    type: "button" as const,
    onClick: () => onPlace(z.place!),
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onHover(z.place),
    onPointerLeave: () => onHover(null),
    "aria-label": t("heatmaps.rowLabel", { zone: z.place!, wins: z.wins, losses: z.losses }),
  });

  return (
    <>
      {enough.length > 0 && (
        <ul className={cn(!nested && "divide-y divide-[var(--divider)]")}>
          {enough.map((z) => (
            <li key={z.place}>
              <button {...row(z)} className={cn(ROW, nested ? "min-h-9" : "min-h-10", "pointer-coarse:min-h-11", hover === z.place && "bg-[var(--surface-2)]")}>
                <span className={cn("truncate", nested ? "pl-6 text-[var(--text-secondary)]" : "font-medium")}>{z.place}</span>
                <Numbers z={z} mean={balance.mean} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {few.length > 0 && (
        <div className={cn(!nested && enough.length > 0 && "border-t border-[var(--border)]")}>
          {!nested && <h3 className="px-3 pb-1 pt-3 text-[13px] font-normal text-[var(--text-tertiary)] sm:px-5">{t("heatmaps.under", { n: MIN_DUELS })}</h3>}
          <ul className={cn("grid grid-cols-2 gap-x-3 sm:pr-3.5", nested ? "pl-[1.875rem] pr-1.5 sm:pl-[2.375rem]" : "px-1.5 pb-2 sm:pl-3.5")}>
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
        <p
          className={cn(
            "flex justify-between py-2 pr-3 text-[13px] text-[var(--text-tertiary)] sm:pr-5",
            nested ? "pl-9 sm:pl-11" : "border-t border-[var(--divider)] pl-3 sm:pl-5"
          )}
        >
          {t("heatmaps.offZones")}
          <span className="font-mono tabular-nums">
            {off.wins}–{off.losses}
          </span>
        </p>
      )}
    </>
  );
}
