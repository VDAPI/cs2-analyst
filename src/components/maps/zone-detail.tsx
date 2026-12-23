"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Panel, ReplayLink } from "@/components/studio";
import { Button, InfoPopover } from "@/components/ui";
import type { HeatEvent, Side, ZoneBalance, ZoneDetail as Detail, ZoneVerdict } from "@/lib/analysis/duel-zones";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { weaponLabel } from "@/lib/utils/weapons";
import { VERDICT_TEXT } from "./zone-list";

/** The replay opens this long before the kill, so the duel itself is seen (64 ticks a second). */
export const LEAD_TICKS = 3 * 64;
const FIRST_DEATHS = 8;

const SIDE_TEXT: Record<Side, string> = { CT: "text-[var(--ct-blue)]", T: "text-[var(--t-gold)]" };

interface ZoneDetailProps {
  place: string;
  detail: Detail;
  verdict: ZoneVerdict;
  /** Positions above or below it, with no area of their own on the map (Hut on A). */
  under: ZoneBalance[];
  onPlace: (place: string) => void;
  nameOf: (steamId: string) => string;
  /** "nick +4, 21 gru" on a screen with several matches, else null. */
  matchLabel: ((match: string) => string) | null;
  tradeSeconds: number;
  /** "8/75": the same on the whole map, under the same filters. */
  tradedEverywhere: string;
  active: HeatEvent | null;
  onActive: (event: HeatEvent | null) => void;
  /** Brings the map into view: on a phone it is above the list. */
  onShowMap: () => void;
  onBack: () => void;
}

export const DETAIL_PANELS = ["heatmapy.skad", "heatmapy.kto", "heatmapy.smierci"];

/** One position opened: from where it gets hit, who dies there, and every death with its way into the replay. */
export function ZoneDetail({ place, detail, verdict, under, onPlace, nameOf, matchLabel, tradeSeconds, tradedEverywhere, active, onActive, onShowMap, onBack }: ZoneDetailProps) {
  const t = useT();
  const [all, setAll] = useState(false);
  const { wins, losses, deaths, traded, players, from } = detail;
  const most = Math.max(1, ...from.map((f) => f.here));
  const shown = all ? deaths : deaths.slice(0, FIRST_DEATHS);
  const share = balanceText(wins, losses);
  const placeName = (p: string | null) => p ?? t("heatmaps.offZones");

  return (
    <>
      <div className="border-b border-[var(--border)] px-3 pb-3 pt-1 sm:px-5">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 px-2 text-[13px] pointer-coarse:min-h-11">
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {t("heatmaps.toBalance")}
        </Button>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-display text-2xl font-semibold leading-none">{place}</h2>
          <span className={cn("font-mono text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums", verdict && VERDICT_TEXT[verdict])}>{share}</span>
          {share.endsWith("%") && (
            <span className="font-mono text-base tabular-nums text-[var(--text-secondary)]">
              {wins}–{losses}
            </span>
          )}
          {losses > 0 && (
            <span className="ml-auto flex items-center gap-1 text-sm text-[var(--text-secondary)]">
              {t("heatmaps.traded")}
              <b className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {traded}/{losses}
              </b>
              <InfoPopover label={t("heatmaps.info")}>{t("heatmaps.tradeInfo", { s: tradeSeconds, all: tradedEverywhere })}</InfoPopover>
            </span>
          )}
        </div>
        {under.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-[var(--text-tertiary)]">
            {t("heatmaps.alsoHere")}
            {under.map((z) => (
              <Button key={z.place} variant="ghost" size="sm" onClick={() => onPlace(z.place!)} className="gap-1.5 px-2 text-[13px] pointer-coarse:min-h-11">
                {z.place}
                <span className={cn("font-mono tabular-nums text-[var(--text-primary)]", z.verdict && VERDICT_TEXT[z.verdict])}>{balanceText(z.wins, z.losses)}</span>
              </Button>
            ))}
          </div>
        )}
      </div>

      {losses === 0 ? (
        <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("heatmaps.noDeaths")}</p>
      ) : (
        <Panel
          id={DETAIL_PANELS[0]}
          title={t("heatmaps.from")}
          className="grow-0"
          summary={from[0] && `${placeName(from[0].place)} ${from[0].here}`}
          actions={<InfoPopover label={t("heatmaps.info")}>{t("heatmaps.fromInfo")}</InfoPopover>}
        >
          <table className="mb-1.5 w-full table-fixed text-sm">
            <thead className="text-xs text-[var(--text-tertiary)]">
              <tr>
                <td className="w-[36%] pl-3 sm:pl-5" />
                <td />
                <th scope="col" className="w-14 pt-2 text-right font-normal">{t("heatmaps.here")}</th>
                <th scope="col" className="w-[5.5rem] pr-3 pt-2 text-right font-normal sm:pr-5">{t("heatmaps.everywhere")}</th>
              </tr>
            </thead>
            <tbody>
              {from.map((f) => (
                <tr key={f.place ?? ""}>
                  <th scope="row" className="truncate py-1 pl-3 text-left font-medium text-[var(--text-primary)] sm:pl-5">{placeName(f.place)}</th>
                  <td>
                    <span aria-hidden className="block h-2.5 rounded-[2px] bg-[var(--text-secondary)]" style={{ width: `${(f.here / most) * 100}%` }} />
                  </td>
                  <td className="text-right font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">{f.here}</td>
                  <td className="pr-3 text-right font-mono tabular-nums text-[var(--text-tertiary)] sm:pr-5">{f.everywhere}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {players.length > 0 && (
        <Panel
          id={DETAIL_PANELS[1]}
          title={t("heatmaps.players")}
          className="grow-0"
          summary={<span className="truncate">{`${nameOf(players[0].id)} ${players[0].wins}–${players[0].losses}`}</span>}
        >
          <ul className="py-1">
            {players.map((p) => (
              <li key={p.id} className="flex items-baseline gap-3 px-3 py-1 text-sm sm:px-5">
                <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">{nameOf(p.id)}</span>
                {p.losses > 0 && (
                  <span className="text-[13px] text-[var(--text-tertiary)]">
                    {t("heatmaps.traded")} <span className="font-mono tabular-nums">{p.traded}/{p.losses}</span>
                  </span>
                )}
                <span className="w-14 text-right font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {p.wins}–{p.losses}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {losses > 0 && (
        <Panel id={DETAIL_PANELS[2]} title={t("heatmaps.deaths")} className="grow-0" summary={losses}>
          <ul className="divide-y divide-[var(--divider)]" onPointerLeave={(e) => e.pointerType === "mouse" && onActive(null)}>
            {shown.map((d) => {
              const on = d === active;
              return (
                <li
                  key={`${d.match}|${d.round}|${d.tick}|${d.victim.id}`}
                  onPointerEnter={(e) => e.pointerType === "mouse" && onActive(d)}
                  className={cn("flex items-center gap-3 pl-3 pr-3 sm:pl-5 sm:pr-5", on && "bg-[var(--surface-2)] shadow-[inset_3px_0_0_var(--accent)]")}
                >
                  <button
                    type="button"
                    aria-current={on || undefined}
                    aria-label={t("heatmaps.showShot", { round: d.round, player: nameOf(d.victim.id) })}
                    onClick={() => {
                      onActive(d);
                      onShowMap();
                    }}
                    className="grid min-h-12 min-w-0 flex-1 grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 py-1.5 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
                  >
                    <span className={cn("font-mono text-sm font-semibold tabular-nums", SIDE_TEXT[d.side])}>R{d.round}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-[var(--text-primary)]">
                        {nameOf(d.victim.id)} <span className="text-[var(--text-secondary)]">{t("heatmaps.fromPlace", { zone: placeName(d.by.place) })}</span>
                      </span>
                      <span className="block truncate text-xs text-[var(--text-tertiary)]">
                        {weaponLabel(d.weapon)}
                        {d.traded && <span className="text-[var(--good)]"> · {t("heatmaps.traded")}</span>}
                        {matchLabel && ` · ${matchLabel(d.match)}`}
                      </span>
                    </span>
                  </button>
                  <ReplayLink size="icon" target={{ matchId: d.match, round: d.round, tick: Math.max(1, d.tick - LEAD_TICKS), player: d.victim.id }} />
                </li>
              );
            })}
          </ul>
          {deaths.length > shown.length && (
            <Button variant="ghost" onClick={() => setAll(true)} className="mx-3 my-1 sm:mx-5">
              {t("heatmaps.showAll", { n: deaths.length })}
            </Button>
          )}
        </Panel>
      )}
    </>
  );
}
