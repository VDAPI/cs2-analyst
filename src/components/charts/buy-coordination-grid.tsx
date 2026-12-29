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

/** The letters of the app's round axis, plus H for a half buy. */
const BUY_LETTER: Record<BuyTypeKey, string> = { PISTOL: "P", ECO: "E", HALF_BUY: "H", FORCE_BUY: "S", FULL_BUY: "F", UNKNOWN: "?" };

export function BuyChip({ buy, short = false, className }: { buy: BuyTypeKey; short?: boolean; className?: string }) {
  const t = useT();
  const name = t(`raport.ekonomia.buy.${buy}`);
  return (
    <span title={short ? name : undefined} className={cn("flex items-center justify-center rounded-md text-xs font-medium", BUY_CLASS[buy], className)}>
      {short ? <><span aria-hidden className="font-mono">{BUY_LETTER[buy]}</span><span className="sr-only">{name}</span></> : name}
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
  // A long match shows letters, so all 30 rounds fit the desktop screen; a phone scrolls inside the table.
  const short = rounds.length > 13;
  const cell = short ? "w-full min-w-6" : "w-12";
  if (!rounds.some((r) => r.us?.players.length)) {
    return <p className="pb-4 text-sm text-[var(--text-tertiary)]">{t("raport.ekonomia.noPlayers")}</p>;
  }
  return (
    <div className="relative -mx-3 space-y-4 overflow-x-auto pb-4 pr-3 sm:-mx-5 sm:pr-5">
      {(["us", "them"] as const).map((key, i) => {
        const players = new Map(rounds.flatMap((r) => (r[key]?.players ?? []).map((p) => [p.steamId, p.name] as const)));
        return (
          <table key={key} className={cn("border-separate border-spacing-x-0.5 border-spacing-y-0.5", short && "w-full table-fixed")} style={short ? { minWidth: 156 + rounds.length * 26 } : undefined}>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-[156px] min-w-[156px] bg-[var(--surface-1)] pl-3 sm:pl-5 text-left text-[13px] font-semibold text-[var(--text-primary)]">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="truncate" title={names[i]}>{names[i]}</span> <span className="font-mono tabular-nums">{sync[i]}%</span>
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
                      "sticky left-0 z-10 max-w-[156px] truncate bg-[var(--surface-1)] pl-3 sm:pl-5 pr-2 text-left text-[13px] font-normal",
                      steamId === me ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                    )}
                  >
                    {name}
                  </th>
                  {rounds.map((r) => {
                    const p = r[key]?.players.find((x) => x.steamId === steamId);
                    return <td key={r.number} className="p-0">{p && <BuyChip buy={p.buy} short={short} className={cn("h-7", cell)} />}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
      {short && (
        <p className="sticky left-0 flex w-max flex-wrap gap-x-3.5 pl-3 sm:pl-5 text-xs text-[var(--text-secondary)]">
          {(["PISTOL", "ECO", "HALF_BUY", "FORCE_BUY", "FULL_BUY"] as const).map((buy) => (
            <span key={buy}>
              <b className="mr-1 font-mono font-semibold text-[var(--text-primary)]">{BUY_LETTER[buy]}</b>
              {t(`raport.ekonomia.buy.${buy}`)}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
