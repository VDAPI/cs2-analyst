"use client";

import { Check } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Economy, EconomyRound, GearGroup } from "@/lib/match/economy";
import { gearVerdict, roundsLabel, type EconomyBreak } from "@/lib/match/economy-story";
import { cn } from "@/lib/utils/cn";
import { shortMoney } from "./money";

const GROUPS: GearGroup[] = ["pricier", "similar", "cheaper"];

/** The top of the screen: did gear decide the match, and where the team's money went wrong. */
export function EconomyStory({
  economy,
  breaks,
  early,
  missing,
  group,
  onGroup,
  selected,
  onBreak,
  onHover,
}: {
  economy: Economy;
  breaks: EconomyBreak[];
  early: boolean;
  /** Rounds without data. */
  missing: string[];
  group: GearGroup | null;
  onGroup: (group: GearGroup | null) => void;
  selected: EconomyBreak | null;
  onBreak: (item: EconomyBreak) => void;
  /** Rounds to light up on the chart while the pointer rests on a row. */
  onHover: (rounds: ((r: EconomyRound) => boolean) | null) => void;
}) {
  const t = useT();
  const { groups, rounds } = economy;
  const verdict = gearVerdict(economy);
  const more = { few: "few", decided: "decided", even: "even" }[verdict.kind as string] as "few" | "decided" | "even" | undefined;
  const shown = GROUPS.filter((g) => groups[g].total > 0);
  const longest = Math.max(12, ...shown.map((g) => groups[g].total));
  const none = breaks.length === 0;

  return (
    <div className={cn("grid border-b border-[var(--border)]", !none && "@[52rem]/studio:grid-cols-2")}>
      <div className={cn("flex flex-col justify-center gap-y-1.5 px-3 py-3 sm:px-5", none && "@[52rem]/studio:grid @[52rem]/studio:grid-cols-2 @[52rem]/studio:items-center @[52rem]/studio:gap-x-8")}>
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5">
            <h2 className="font-display text-xl font-bold leading-7 text-[var(--text-primary)] sm:text-[22px]">{t(`raport.ekonomia.verdict.${verdict.kind}`, { n: verdict.n, total: verdict.total })}</h2>
            <span className="flex items-center gap-x-2.5">
              {more && <span className="text-sm text-[var(--text-secondary)]">{t(`raport.ekonomia.verdictMore.${more}`, { n: verdict.n, total: verdict.total })}</span>}
              <InfoPopover label={t("raport.wspolne.info")}>
                {t("raport.ekonomia.gearInfo")}
                {early && <> {t("raport.ekonomia.earlyInfo")}</>}
                {missing.length > 0 && <> {t("raport.ekonomia.missingInfo", { rounds: missing.join(", ") })}</>}
              </InfoPopover>
            </span>
          </div>
          {none && (
            <p className="mt-1 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              {!early && <Check className="h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden />}
              {t(early ? "raport.ekonomia.breaks.early" : "raport.ekonomia.breaks.none")}
            </p>
          )}
        </div>
        <div className="-mx-2">
          {shown.map((g) => {
            const { won, total } = groups[g];
            const label = t(`raport.ekonomia.${g}`);
            const inGroup = (r: EconomyRound) => r.group === g;
            return (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                aria-label={t("raport.ekonomia.groupShow", { label, won, total })}
                onClick={() => onGroup(group === g ? null : g)}
                onPointerEnter={(e) => e.pointerType === "mouse" && onHover(inGroup)}
                onPointerLeave={() => onHover(null)}
                className="grid h-7 w-full grid-cols-[104px_minmax(0,1fr)_56px] items-center gap-x-2 rounded-md px-2 text-left transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)] pointer-coarse:h-11"
              >
                <span className="truncate text-[13px] font-medium text-[var(--text-secondary)]">{label}</span>
                {/* One square is one round, the won ones first: both the share and the number of rounds can be compared at a glance. */}
                <span aria-hidden className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${longest}, minmax(0, 22px))` }}>
                  {Array.from({ length: total }, (_, i) => (
                    <i key={i} className={cn("h-3.5 rounded-[3px]", i < won ? "bg-[var(--accent-2)]" : "bg-[var(--surface-3)] shadow-[inset_0_0_0_1px_var(--border-hover)]")} />
                  ))}
                </span>
                <span className="text-right font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                  {won}
                  <span className="text-[var(--text-secondary)]">/{total}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!none && (
        <div className="flex flex-col justify-center border-[var(--border)] px-3 pb-2 pt-2.5 sm:px-5 @max-[52rem]/studio:border-t @[52rem]/studio:border-l">
          <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">{t("raport.ekonomia.breaks.title")}</h2>
          <ul className="-mx-2 mt-1">
            {breaks.map((b) => (
              <li key={b.rounds[0]}>
                <button
                  type="button"
                  aria-pressed={b === selected}
                  onClick={() => onBreak(b)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && onHover((r) => b.rounds.includes(r.number))}
                  onPointerLeave={() => onHover(null)}
                  className="grid min-h-11 w-full grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2 rounded-md px-2 py-0.5 text-left transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)]"
                >
                  <span className="font-mono text-base font-semibold tabular-nums text-[var(--warning)]">
                    R{roundsLabel(b.rounds)}
                  </span>
                  <BreakText item={b} round={rounds.find((r) => r.number === b.rounds[0])!} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function BreakText({ item, round }: { item: EconomyBreak; round: EconomyRound }) {
  const t = useT();
  const locale = useLocale();
  const advice = round.advice;
  let title = "";
  let tip = "";
  if (item.kind === "player") {
    if (!advice) return null;
    const nameOf = (id?: string) => round.us?.players.find((p) => p.steamId === id)?.name ?? "";
    title = t(`raport.ekonomia.breakTitle.${advice.kind}`, { name: nameOf(advice.steamId) });
    tip = t(`raport.ekonomia.breakAdvice.${advice.kind}`, { amount: shortMoney(advice.amount, locale), mate: nameOf(advice.mate) });
  } else {
    const buy = t(`raport.ekonomia.buy.${item.buy}`);
    const key = item.kind === "eco" && item.afterPistol ? "ecoPistol" : item.kind;
    title = t(`raport.ekonomia.breakTitle.${key}`, { buy: item.kind === "upset" ? buy.toLowerCase() : buy });
    tip = t(`raport.ekonomia.breakAdvice.${item.kind}`, { n: item.rounds[0], next: item.rounds[0] + 1 });
  }
  return (
    <span className="min-w-0 leading-5">
      <strong className="block truncate text-[15px] font-semibold text-[var(--text-primary)]">{title}</strong>
      <span className="block truncate text-[13px] leading-4 text-[var(--text-secondary)] max-sm:whitespace-normal">{tip}</span>
    </span>
  );
}
