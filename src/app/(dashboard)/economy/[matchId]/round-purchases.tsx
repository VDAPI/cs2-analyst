"use client";

import { ChevronLeft, ChevronRight, Lightbulb, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BuyChip } from "@/components/charts/buy-coordination-grid";
import { Segmented } from "@/components/tools/segmented";
import { Button, InfoPopover, buttonVariants } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { EconomyRound, EconomyTeam } from "@/lib/match/economy";
import { cn } from "@/lib/utils/cn";
import { shortMoney } from "./money";

/** Gear of a player with everything: AWP, vest and helmet, kit and grenades. */
const BAR_MAX = 7000;
const SIDE_TEXT = { CT: "text-[var(--ct-blue)]", T: "text-[var(--t-gold)]" } as const;

/** One round: the advice, then both teams' players with gear and cash left. */
export function RoundPurchases({
  matchId,
  round,
  names,
  me,
  early,
  advised,
  onPick,
  onPrev,
  onNext,
}: {
  matchId: string;
  round: EconomyRound;
  names: [string, string];
  me: string | null;
  early: boolean;
  /** Rounds with advice, for the shortcuts. */
  advised: EconomyRound[];
  onPick: (round: number) => void;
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
  const vars = advice && {
    name: nameOf(advice.steamId),
    mate: nameOf(advice.mate),
    amount: money(advice.amount),
    left: money(advice.left),
    bonus: money(advice.bonus ?? 0),
    price: money(advice.price ?? 0),
    rifle: round.side === "CT" ? "M4" : "AK",
    next: n + 1,
  };

  return (
    <section aria-label={t("raport.ekonomia.round")} className="border-b border-[var(--border)] px-3 py-3 sm:px-5">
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
        {advised.length > 0 && (
          <div className="flex min-w-0 items-center gap-1.5 max-md:order-last max-md:grow max-md:basis-3/5 max-md:flex-wrap md:overflow-x-auto md:[scrollbar-width:none] md:ml-4 md:flex-1">
            <span className="shrink-0 text-[13px] text-[var(--text-secondary)]">{t("raport.ekonomia.advices")}</span>
            {advised.map((r) => (
              <button
                key={r.number}
                type="button"
                aria-pressed={r.number === n}
                onClick={() => onPick(r.number)}
                className="inline-flex h-8 max-w-full shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 text-[13px] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-pressed:border-[var(--border-active)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:text-[var(--text-primary)] max-md:h-11"
              >
                <span className="font-mono font-semibold text-[var(--warning)]">R{r.number}</span>
                {r.number !== n && t(`raport.ekonomia.chip.${r.advice!.kind}`, { amount: money(r.advice!.amount) })}
              </button>
            ))}
          </div>
        )}
        {us && them && (
          <span className="order-last ml-auto flex gap-1.5 font-mono text-sm font-semibold tabular-nums md:hidden">
            <span className={SIDE_TEXT[us.side]}>{money(us.gear)}</span>:<span className={SIDE_TEXT[them.side]}>{money(them.gear)}</span>
          </span>
        )}
        <Link href={`/replay/${matchId}?round=${n}`} aria-label={t("raport.ekonomia.replay", { n })} className={cn(buttonVariants({ size: "sm" }), "ml-auto text-[13px]")}>
          <Play className="h-3.5 w-3.5" aria-hidden />
          <span className="max-md:hidden">{t("raport.ekonomia.replay", { n })}</span>
          <span className="md:hidden">Replay</span>
        </Link>
      </div>

      {advice && vars ? (
        <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-[var(--surface-2)] px-3 py-1.5">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
          <p className="text-[13px] leading-5 text-[var(--text-secondary)]">
            <strong className="text-sm font-semibold text-[var(--text-primary)]">{t(`raport.ekonomia.advice.${advice.kind}`, vars)}</strong>
          </p>
          <InfoPopover label={t("raport.wspolne.info")}>{t(`raport.ekonomia.why.${advice.kind}`, vars)}</InfoPopover>
        </div>
      ) : null}

      {us && them ? (
        <>
          {/* Nobody's match: the tabs above already pick the team. */}
          {me && <Segmented
            className="mt-3 md:hidden"
            label={t("raport.ekonomia.teamPick")}
            value={shown}
            onChange={setShown}
            options={[
              { value: "us", label: names[0] },
              { value: "them", label: names[1] },
            ]}
          />}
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
        <col />
        <col className="w-[62px]" />
        <col className="w-[104px] md:w-[192px]" />
        <col className="w-[64px]" />
      </colgroup>
      <thead>
        <tr className="h-8 text-[13px]">
          <th scope="col" className="truncate text-left font-semibold text-[var(--text-primary)]">
            {name} <span className={cn("font-mono", ct ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>{team.side}</span>
          </th>
          <th scope="col">
            <span className="sr-only">{t("raport.ekonomia.type")}</span>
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
                {p.off != null && (
                  <span title={t("raport.ekonomia.off", { diff: signed(p.off) })} className="shrink-0 rounded bg-[var(--surface-3)] px-1.5 font-mono text-xs font-medium leading-5 text-[var(--text-primary)]">
                    {signed(p.off)}
                  </span>
                )}
                <span className="h-1.5 w-[72px] overflow-hidden rounded-full bg-[var(--surface-3)] max-md:hidden">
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
        <tr className="h-7 border-t border-[var(--border-hover)] font-mono font-semibold tabular-nums text-[var(--text-primary)]">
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
