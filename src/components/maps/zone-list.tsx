"use client";

import { ChevronDown } from "lucide-react";
import { usePanelState } from "@/components/studio/panel-state";
import { MIN_DUELS, onlyZone, rankZones, winShare, type Balance, type Region, type RegionBalance, type ZoneBalance, type ZoneVerdict } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import type { TFunction } from "@/lib/i18n/translate";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { regionOpen, regionToggleId, startsOpen } from "./zone-open";

export const VERDICT_TEXT = { good: "text-[var(--good)]", bad: "text-[var(--mistake)]" } as const;
const VERDICT_FILL = { good: "bg-[var(--good)]", bad: "bg-[var(--mistake)]" } as const;
/** What a team calls the parts of a map, the same in every language. */
export const REGION_SHORT: Record<Exclude<Region, "rest">, string> = { A: "A", B: "B", mid: "Mid", ramp: "Ramp", outside: "Outside", lobby: "Lobby" };
/** "Rejon Mid": told apart from the position "Mid". */
export const regionName = (t: TFunction, region: Region) => (region === "rest" ? t("heatmaps.regionRest") : t("heatmaps.region", { name: REGION_SHORT[region] }));

/** Gap to the average that fills half of the bar, the same on every screen: 4 pp has to look like 4 pp. */
export const BAR_GAP = 0.3;

interface ZoneListProps {
  balance: Balance;
  /** Parts of the map; null = the map isn't split, one plain list. */
  regions: readonly RegionBalance[] | null;
  hover: string | null;
  onHover: (place: string | null) => void;
  onPlace: (place: string) => void;
}

/** Duels per part of the map, and inside it per position: a share against the average, or just the count when there are few. */
export function ZoneList({ regions, ...list }: ZoneListProps) {
  const t = useT();
  const { shut: kept, toggle } = usePanelState();
  const { hover, onHover, onPlace } = list;
  const axis = [...list.balance.zones, ...(regions ?? [])].some((z) => z.wins + z.losses >= MIN_DUELS) && (
    <p aria-hidden className={cn(ROW, "pt-1.5 text-xs text-[var(--text-tertiary)]")}>
      <span />
      <span className="text-center">{t("heatmaps.average")}</span>
    </p>
  );
  if (!regions)
    return (
      <>
        {axis}
        <Positions zones={list.balance.zones} {...list} />
      </>
    );
  return (
    <ul>
      {axis && <li>{axis}</li>}
      {regions.map((r) => {
        const only = onlyZone(r);
        if (only)
          return (
            <li key={r.region} className="border-b border-[var(--border)] last:border-b-0">
              <button {...zoneButton(t, only, only.place, onHover, onPlace)} className={cn(ROW, "min-h-12", hover === only.place && "bg-[var(--surface-2)]")}>
                <span className="min-w-0 pl-6">
                  <span className="block truncate font-semibold">{regionName(t, r.region)}</span>
                  <span className="block truncate text-xs text-[var(--text-secondary)]">{only.place}</span>
                </span>
                <Numbers z={only} mean={list.balance.mean} />
              </button>
            </li>
          );
        const start = startsOpen(r);
        const open = regionOpen(kept, r.region, start);
        const id = `heatmaps-region-${r.region}`;
        return (
          <li key={r.region} className="border-b border-[var(--border)] last:border-b-0">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => toggle(regionToggleId(kept, r.region, start))}
              className={cn(ROW, "min-h-10 font-semibold pointer-coarse:min-h-11 hover:bg-[var(--surface-2)]")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150", !open && "-rotate-90")} />
                <span className="truncate">{regionName(t, r.region)}</span>
              </span>
              <Numbers z={r} mean={list.balance.mean} />
            </button>
            <div id={id} hidden={!open} className="pb-1">
              {open && <Positions zones={r.zones} nested {...list} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Opens a position, and points at it on the map. */
const zoneButton = (t: TFunction, z: Pick<ZoneBalance, "wins" | "losses">, place: string, onHover: ZoneListProps["onHover"], onPlace: ZoneListProps["onPlace"]) => ({
  type: "button" as const,
  onClick: () => onPlace(place),
  onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onHover(place),
  onPointerLeave: () => onHover(null),
  "aria-label": t("heatmaps.rowLabel", { zone: place, wins: z.wins, losses: z.losses }),
});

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
  const row = (z: ZoneBalance) => zoneButton(t, z, z.place!, onHover, onPlace);

  return (
    <>
      {enough.length > 0 && (
        <ul className={cn(!nested && "divide-y divide-[var(--divider)]")}>
          {enough.map((z) => (
            <li key={z.place}>
              <button {...row(z)} className={cn(ROW, nested ? "min-h-8" : "min-h-10", "pointer-coarse:min-h-11", hover === z.place && "bg-[var(--surface-2)]")}>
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
          <ul className={cn("grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-x-3 sm:pr-3.5", nested ? "pl-[1.875rem] pr-1.5 sm:pl-[2.375rem]" : "px-1.5 pb-2 sm:pl-3.5")}>
            {few.map((z) => (
              <li key={z.place}>
                <button
                  {...row(z)}
                  className={cn(
                    "flex min-h-7 w-full items-center justify-between gap-2 rounded px-1.5 text-left text-sm focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11",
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
