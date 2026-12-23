"use client";

import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { EconomyRound } from "@/lib/match/economy";
import { BUY_SYNC_DESYNC_THRESHOLD } from "@/lib/utils/buySync";
import type { BuyTypeKey } from "@/lib/utils/buyType";
import { cn } from "@/lib/utils/cn";

/** One neutral scale, the richer the buy the lighter the fill: violet stays for switches and the replay, red and green for mistakes and good plays. */
const BUY_CLASS: Record<BuyTypeKey, string> = {
  FULL_BUY: "bg-[color-mix(in_srgb,var(--text-secondary)_26%,var(--surface-1))] text-[var(--text-primary)]",
  FORCE_BUY: "bg-[color-mix(in_srgb,var(--text-secondary)_16%,var(--surface-1))] text-[var(--text-primary)]",
  HALF_BUY: "bg-[color-mix(in_srgb,var(--text-secondary)_8%,var(--surface-1))] text-[var(--text-secondary)]",
  ECO: "border border-[var(--border)] text-[var(--text-secondary)]",
  PISTOL: "border border-dashed border-[var(--border-hover)] text-[var(--text-secondary)]",
  UNKNOWN: "text-[var(--text-tertiary)]",
};

export function BuyChip({ buy, className }: { buy: BuyTypeKey; className?: string }) {
  const t = useT();
  return (
    <span className={cn("flex items-center justify-center rounded-md text-xs font-medium", BUY_CLASS[buy], className)}>
      {t(`raport.ekonomia.buy.${buy}`)}
    </span>
  );
}

/** Every player's kind of buy in every round, one block per team, with how often the team bought together. */
export function BuyCoordinationGrid({
  rounds,
  names,
  me,
  sync,
  onSelect,
}: {
  rounds: EconomyRound[];
  names: [string, string];
  me: string | null;
  /** Average buy sync of both teams, %. */
  sync: [number | null, number | null];
  onSelect: (round: number) => void;
}) {
  const t = useT();
  // 24 rounds fit the desktop card.
  const cell = rounds.length > 13 ? "w-12 md:w-[35px] md:text-[11px]" : "w-12";
  if (!rounds.some((r) => r.us?.players.length)) {
    return <p className="pb-4 text-sm text-[var(--text-tertiary)]">{t("raport.ekonomia.noPlayers")}</p>;
  }
  return (
    <div className="-mx-4 space-y-4 overflow-x-auto pb-4 pr-4">
      {(["us", "them"] as const).map((key, i) => {
        const players = new Map(rounds.flatMap((r) => (r[key]?.players ?? []).map((p) => [p.steamId, p.name] as const)));
        return (
          <table key={key} className="border-separate border-spacing-x-0.5 border-spacing-y-0.5">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-[132px] min-w-[132px] bg-[var(--surface-1)] pl-4 text-left text-[13px] font-semibold text-[var(--text-primary)]">
                  <span className="flex items-center gap-2">
                    {names[i]} <span className="font-mono tabular-nums">{sync[i]}%</span>
                    {i === 0 && <InfoPopover label={t("raport.ekonomia.sync")}>{t("raport.ekonomia.syncInfo", { min: BUY_SYNC_DESYNC_THRESHOLD })}</InfoPopover>}
                  </span>
                </th>
                {rounds.map((r) => {
                  const value = r[key]?.sync;
                  return (
                    <th key={r.number} scope="col" className="p-0">
                      <button
                        type="button"
                        onClick={() => onSelect(r.number)}
                        aria-label={`${t("raport.ekonomia.round")} ${r.number}`}
                        title={value == null ? undefined : `${t("raport.ekonomia.sync")}: ${value}%`}
                        className={cn(
                          "h-8 rounded-md font-mono text-[13px] font-medium tabular-nums hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] max-md:h-11",
                          cell,
                          value != null && value < BUY_SYNC_DESYNC_THRESHOLD ? "text-[var(--mistake)]" : "text-[var(--text-secondary)]"
                        )}
                      >
                        {r.number}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {[...players].map(([steamId, name]) => (
                <tr key={steamId}>
                  <th
                    scope="row"
                    title={name}
                    className={cn(
                      "sticky left-0 z-10 max-w-[132px] truncate bg-[var(--surface-1)] pl-4 pr-2 text-left text-[13px] font-normal",
                      steamId === me ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                    )}
                  >
                    {name}
                  </th>
                  {rounds.map((r) => {
                    const p = r[key]?.players.find((x) => x.steamId === steamId);
                    return <td key={r.number} className="p-0">{p && <BuyChip buy={p.buy} className={cn("h-7", cell)} />}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
