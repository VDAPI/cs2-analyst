"use client";

import { useState } from "react";
import { ChevronDown, EyeOff } from "lucide-react";
import { GrenadeIcon, VERDICT_TOKEN, VerdictBar } from "@/components/maps/utility-icons";
import { MiniPath } from "@/components/maps/utility-path";
import { MIN_JUDGED, wasteOf, type PlayerUtilityRow, type UtilityEvent } from "@/components/maps/utility-targets";
import { ReplayLink } from "@/components/studio";
import { GRENADE_STYLE } from "@/lib/canvas/palette";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { clockText, effectText, money, replayTick, verdictText } from "./throw-text";

const COUNTED = ["SMOKE", "FLASH", "HE", "MOLOTOV"] as const;

/** Who throws what and what it gives; in "no effect" who wastes how much. A name filters the screen. */
export function PlayerTable({
  rows,
  waste,
  pocket,
  teamOf,
  picked,
  onPick,
}: {
  rows: PlayerUtilityRow[];
  waste: boolean;
  /** $ left at death per player; null when a filter makes whole-match numbers wrong. */
  pocket: Record<string, number | null> | null;
  teamOf: Map<string, "CT" | "T">;
  picked: string | null;
  onPick: (steamId: string | null) => void;
}) {
  const t = useT();
  return (
    <div className="table-scroll">
      <table className="data-table max-sm:[&_td:first-child]:max-w-28 [&_td]:!py-0 [&_td]:!px-1.5 [&_th]:!px-1.5 [&_td:last-child]:!pr-3 [&_th:last-child]:!pr-3 sm:[&_td:last-child]:!pr-5 sm:[&_th:last-child]:!pr-5 [&_td:first-child]:!pl-3 [&_th:first-child]:!pl-3 sm:[&_td:first-child]:!pl-5 sm:[&_th:first-child]:!pl-5">
        <thead>
          {!waste && (
            <tr className="[&_th]:!border-b-0 [&_th]:!pb-0">
              <td />
              <td />
              <th scope="colgroup" colSpan={COUNTED.length} className="!text-center">
                {t("grenadesView.thrown")}
              </th>
              <td colSpan={2} />
            </tr>
          )}
          <tr>
            <th scope="col">{t("grenadesView.player")}</th>
            <th scope="col" className="!text-right">{t(waste ? "grenadesView.waste" : "grenadesView.worked")}</th>
            {waste ? (
              <>
                <th scope="col" className="!text-right">{t("grenadesView.cost")}</th>
                {pocket && <th scope="col" className="!text-right">{t("grenadesView.pocket")}</th>}
              </>
            ) : (
              <>
                {COUNTED.map((type) => (
                  <th key={type} scope="col">
                    <span className="flex justify-center">
                      <GrenadeIcon type={type} />
                      <span className="sr-only">{GRENADE_STYLE[type].label}</span>
                    </span>
                  </th>
                ))}
                <th scope="col">
                  <span className="flex justify-end">
                    <EyeOff aria-hidden className="h-4 w-4" />
                    <span className="sr-only">{t("grenadesView.blinded")}</span>
                  </span>
                </th>
                <th scope="col" className="!text-right">{t("grenadesView.damage")}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const active = r.steamId === picked;
            const left = pocket?.[r.steamId];
            return (
              <tr key={r.steamId}>
                <td className={cn(active && "!bg-[var(--surface-3)]")}>
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={t("grenadesView.onlyPlayer", { name: r.player })}
                    onClick={() => onPick(active ? null : r.steamId)}
                    className={cn(
                      "flex min-h-10 w-full items-center gap-2 text-left text-sm hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11",
                      active && "font-semibold text-[var(--text-primary)]"
                    )}
                  >
                    <i aria-hidden className="h-4 w-0.5 shrink-0" style={{ backgroundColor: teamOf.get(r.steamId) === "T" ? "var(--t-gold)" : "var(--ct-blue)" }} />
                    <span className="truncate">{r.player}</span>
                  </button>
                </td>
                <td>
                  <span className="flex items-center justify-end gap-3">
                    {r.judged >= MIN_JUDGED && <VerdictBar worked={r.worked} wasted={r.wasted} team={r.team} waste={waste} className={cn("hidden w-16 @[34rem]/targets:w-24", waste ? "@[26rem]/targets:flex" : "@[34rem]/targets:flex")} />}
                    <span className="w-11 text-right">
                      <b className="font-semibold text-[var(--text-primary)]">{waste ? wasteOf(r) : r.worked}</b>
                      <span className="text-[var(--text-tertiary)]">/{r.judged}</span>
                    </span>
                    {!waste && (
                      <span className="hidden w-7 text-left text-[13px] text-[var(--text-secondary)] @[27rem]/targets:inline" title={t("grenadesView.neutral")}>
                        {r.neutral > 0 && `+${r.neutral}`}
                      </span>
                    )}
                  </span>
                </td>
                {waste ? (
                  <>
                    <td className="!text-right">{money(r.wasteCost)}</td>
                    {pocket && <td className="!text-right">{left == null ? "–" : money(left)}</td>}
                  </>
                ) : (
                  <>
                    {COUNTED.map((type) => (
                      <td key={type}>{r.byType[type] || "–"}</td>
                    ))}
                    <td className="!text-right">{r.flashed}</td>
                    <td className="!text-right">{r.damage}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Throws listed before "show more": a whole match is a few hundred rows. */
const ROWS = 50;

/** Every grenade in order, for looking one up; decoys only live here. */
export function ThrowTable({ events, mapConfig }: { events: UtilityEvent[]; mapConfig: RadarConfig | null }) {
  const t = useT();
  const locale = useLocale();
  const [all, setAll] = useState(false);
  return (
    <div className="table-scroll max-h-[28rem] overflow-y-auto border-t border-[var(--border)]">
      <table className="data-table max-sm:[&_td]:!px-2 max-sm:[&_th]:!px-2 max-sm:[&_td:first-child]:!pl-3 max-sm:[&_th:first-child]:!pl-3 max-sm:[&_td:first-child]:max-w-28 max-sm:[&_td:first-child]:truncate [&_td]:!py-1 [&_td]:!text-left sm:[&_td:first-child]:!pl-5 sm:[&_th:first-child]:!pl-5 [&_th]:!text-left">
        <thead className="sticky top-0 z-[2] bg-[var(--surface-1)]">
          <tr>
            <th scope="col">{t("grenadesView.player")}</th>
            <th scope="col">{t("grenadesView.round")}</th>
            <th scope="col"><span className="max-sm:sr-only">{t("grenadesView.type")}</span></th>
            <th scope="col">{t("grenadesView.effect")}</th>
            <th scope="col">{t("grenadesView.path")}</th>
            <th scope="col"><span className="sr-only">{t("grenadesView.replayAt")}</span></th>
          </tr>
        </thead>
        <tbody>
          {(all ? events : events.slice(0, ROWS)).map((e) => (
            <tr key={e.id}>
              <td className="text-[var(--text-primary)]">{e.player}</td>
              <td>
                R{e.round}
                {e.clock != null && ` ${clockText(e.clock)}`}
              </td>
              <td>
                <span className="flex items-center gap-2 font-sans">
                  <GrenadeIcon type={e.type} verdict={e.verdict} />
                  <span className="max-sm:sr-only">{GRENADE_STYLE[e.type].label}</span>
                </span>
              </td>
              <td>
                <span className="flex items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0 max-sm:text-[13px] max-sm:leading-tight">
                  <span className="font-sans" style={{ color: e.verdict === "none" ? "var(--text-secondary)" : VERDICT_TOKEN[e.verdict] }}>{verdictText(e, t)}</span>
                  <span className="sm:hidden">{effectText(e, t, locale, true)}</span>
                  <span className="max-sm:hidden">{effectText(e, t, locale)}</span>
                </span>
              </td>
              <td className="!font-sans">
                <span className="flex items-center gap-2">
                  {e.fromPlace ?? "?"} → {e.place ?? "?"}
                  {e.fromPlace === e.place && <MiniPath events={[e]} mapConfig={mapConfig} className="-my-1 h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11" />}
                </span>
              </td>
              <td>
                <ReplayLink
                  size="icon"
                  target={{ matchId: e.matchId, round: e.round, tick: replayTick(e), player: e.steamId }}
                  time={e.clock != null ? clockText(e.clock) : undefined}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!all && events.length > ROWS && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="sticky left-0 flex min-h-11 w-full items-center gap-2 px-3 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
        >
          <ChevronDown aria-hidden className="h-4 w-4" />
          {t("grenadesView.moreThrows", { n: events.length - ROWS })}
        </button>
      )}
    </div>
  );
}
