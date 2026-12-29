"use client";

import { ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import { useState } from "react";
import { BuyChip } from "@/components/charts/buy-coordination-grid";
import { ReplayLink } from "@/components/studio";
import { Segmented } from "@/components/tools/segmented";
import { Button, InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { EconomyRound, EconomyTeam } from "@/lib/match/economy";
import { isMistake, type EconomyBreak } from "@/lib/match/economy-story";
import { cn } from "@/lib/utils/cn";
import { shortMoney } from "./money";

/** Gear of a player with everything: AWP, vest and helmet, kit and grenades. */
const BAR_MAX = 7000;
const SIDE_TEXT = { CT: "text-[var(--ct-blue)]", T: "text-[var(--t-gold)]" } as const;

/** One round: what the recorded money says about it, then both teams' players with gear and cash left. */
export function RoundPurchases({
  matchId,
  round,
  names,
  me,
  early,
  item,
  onPrev,
  onNext,
}: {
  matchId: string;
  round: EconomyRound;
  names: [string, string];
  me: string | null;
  early: boolean;
  /** The break this round belongs to; its title and advice are in the list on top. */
  item: EconomyBreak | null;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  // On a phone one team at a time; side by side from md up.
  const [shown, setShown] = useState<"us" | "them">("us");
  const money = (v: number) => shortMoney(v, locale);
  const { us, them, advice, number: n } = round;
  const nameOf = (steamId: string | undefined) => us?.players.find((p) => p.steamId === steamId)?.name ?? "";

  let tip: string | null = null;
  let proof: string | null = null;
  // A lost full buy needs no lesson: its amounts are in the list, on the axis and in the tables.
  if (item && isMistake(item) && item.kind !== "player" && item.kind !== "upset") {
    proof = t(`raport.ekonomia.breakWhy.${item.kind}`, { cash: money(item.cash), saved: money(item.saved), need: money(item.need), next: item.rounds[0] + 1 });
  } else if (advice) {
    const vars = {
      name: nameOf(advice.steamId),
      mate: nameOf(advice.mate),
      amount: money(advice.amount),
      left: money(advice.left),
      bonus: money(advice.bonus ?? 0),
      price: money(advice.price ?? 0),
      rifle: round.side === "CT" ? "M4" : "AK",
      next: n + 1,
    };
    // Advice that didn't make the short list on top is said here.
    if (!item) tip = t(`raport.ekonomia.advice.${advice.kind}`, vars);
    proof = t(`raport.ekonomia.why.${advice.kind}`, vars);
  }

  return (
    <section aria-label={t("raport.ekonomia.round")} className="scroll-mt-20 border-b border-[var(--border)] px-3 py-2.5 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="icon" aria-label={t("raport.ekonomia.prev")} disabled={!onPrev} onClick={onPrev}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>
        <h2 className="min-w-[76px] text-center font-display text-base font-semibold text-[var(--text-primary)] md:min-w-[92px] md:text-lg">
          {t("raport.ekonomia.round")} <span className="font-mono tabular-nums">{n}</span>
        </h2>
        <Button variant="secondary" size="icon" aria-label={t("raport.ekonomia.next")} disabled={!onNext} onClick={onNext}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
        <span className={cn("ml-1 text-sm font-semibold max-md:hidden", round.won ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>
          {t(round.won ? "raport.ekonomia.won" : "raport.ekonomia.lost")}
        </span>
        {/* The chart has no amounts on a phone. */}
        {us && them && (
          <p className="order-last flex basis-full items-center gap-2 text-sm font-semibold md:hidden">
            <span className={round.won ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]"}>{t(round.won ? "raport.ekonomia.won" : "raport.ekonomia.lost")}</span>
            <span className="ml-auto font-mono tabular-nums">
              {[us, them].map((team, i) => (
                <span key={i}>
                  {i > 0 && " : "}
                  <span className={SIDE_TEXT[team.side]}>{t(`raport.ekonomia.buy.${team.buy}`)} {money(team.gear)}</span>
                </span>
              ))}
            </span>
          </p>
        )}
        {proof && (
          <p className="flex min-w-0 items-start gap-2 text-sm leading-5 text-[var(--text-secondary)] max-lg:order-last max-lg:basis-full lg:ml-3 lg:flex-1">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
            <span className="min-w-0">
              {tip && <strong className="font-semibold text-[var(--text-primary)]">{tip}. </strong>}
              {proof}
            </span>
          </p>
        )}
        <ReplayLink target={{ matchId, round: n }} className="ml-auto" />
      </div>

      {us && them ? (
        <>
          <Segmented
            className="mt-3 md:hidden"
            label={t("raport.ekonomia.teamPick")}
            value={shown}
            onChange={setShown}
            options={[
              { value: "us", label: `${names[0]} ${us.side}` },
              { value: "them", label: `${names[1]} ${them.side}` },
            ]}
          />
          <div className="mt-2 grid gap-x-8 md:grid-cols-2">
            <TeamTable team={us} name={names[0]} me={me} early={early} flagged={advice?.steamId} className={shown === "us" ? "" : "max-md:hidden"} />
            <TeamTable team={them} name={names[1]} me={me} early={early} className={shown === "them" ? "" : "max-md:hidden"} />
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-[var(--text-tertiary)]">{t("raport.ekonomia.none")}</p>
      )}
    </section>
  );
}

function TeamTable({ team, name, me, early, flagged, className }: { team: EconomyTeam; name: string; me: string | null; early: boolean; flagged?: string; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const ct = team.side === "CT";
  const signed = (v: number) => `${v > 0 ? "+" : "−"}${shortMoney(Math.abs(v), locale)}`;
  return (
    <table className={cn("w-full table-fixed text-sm", className)}>
      <colgroup>
        <col className="@[52rem]/studio:w-[28%]" />
        <col className="w-[62px]" />
        <col className="w-[104px] @[52rem]/studio:w-auto" />
        <col className="w-[64px]" />
      </colgroup>
      <thead>
        <tr className="h-8 text-[13px]">
          <th scope="col" colSpan={2} className="truncate text-left font-semibold text-[var(--text-primary)]">
            {/* On a phone the switch above names the team. */}
            <span className="max-md:sr-only">
              {name} <span className={cn("font-mono", SIDE_TEXT[team.side])}>{team.side}</span>
            </span>
          </th>
          <th scope="col" className="text-right font-normal text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-2">
              <InfoPopover label={t("raport.wspolne.info")}>
                {t("raport.ekonomia.buyInfo", { ct: "3550", t: "3350" })}
                {early && <> {t("raport.ekonomia.earlyInfo")}</>}
              </InfoPopover>
              {t("raport.ekonomia.gear")}
            </span>
          </th>
          <th scope="col" className="text-right font-normal text-[var(--text-secondary)]">{t("raport.ekonomia.left")}</th>
        </tr>
      </thead>
      <tbody>
        {team.players.map((p) => (
          <tr key={p.steamId} className={cn("h-9 border-t border-[var(--divider)] md:h-7", p.steamId === flagged && "bg-[var(--warning-muted)]")}>
            <th scope="row" title={p.name} className={cn("truncate pl-1 pr-2 text-left font-normal", p.steamId === me ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
              {p.name}
            </th>
            <td>
              <BuyChip buy={p.buy} className="h-[22px] w-[56px]" />
            </td>
            <td className="pl-2">
              <span className="flex items-center justify-end gap-2">
                {/* Its place is kept, so every bar starts in the same spot. */}
                <span className="flex shrink-0 justify-end @[52rem]/studio:w-12">
                  {/* Extras of a player with a full buy in a full-buying team are no news. */}
                  {p.off != null && !(p.buy === "FULL_BUY" && team.buy === "FULL_BUY") && (
                    <span title={t("raport.ekonomia.off", { diff: signed(p.off) })} className="rounded bg-[var(--surface-3)] px-1.5 font-mono text-xs font-medium leading-5 text-[var(--text-primary)]">
                      {signed(p.off)}
                    </span>
                  )}
                </span>
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)] @max-[52rem]/studio:hidden">
                  <span
                    style={{ width: `${Math.min(100, (p.gear / BAR_MAX) * 100)}%` }}
                    className={cn("block h-full rounded-full", ct ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")}
                  />
                </span>
                <span className="w-9 text-right font-mono font-medium tabular-nums text-[var(--text-primary)]">{shortMoney(p.gear, locale)}</span>
              </span>
            </td>
            <td className="pr-1 text-right font-mono tabular-nums text-[var(--text-secondary)]">{shortMoney(p.left, locale)}</td>
          </tr>
        ))}
        <tr className="h-9 border-t border-[var(--border-hover)] md:h-7 font-mono font-semibold tabular-nums text-[var(--text-primary)]">
          <th scope="row" className="pl-1 text-left font-sans text-[13px] font-normal text-[var(--text-secondary)]">
            {t("raport.ekonomia.total")}
          </th>
          <td />
          <td className="text-right">{shortMoney(team.gear, locale)}</td>
          <td className="pr-1 text-right">{shortMoney(team.left, locale)}</td>
        </tr>
      </tbody>
    </table>
  );
}
