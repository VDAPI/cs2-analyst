"use client";

import { Check } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/format";
import type { Economy, EconomyRound, EconomyTeam, GearGroup } from "@/lib/match/economy";
import { evenRounds, gearVerdict, isMistake, roundsLabel, type EconomyBreak, type EconomySteal } from "@/lib/match/economy-story";
import { cn } from "@/lib/utils/cn";
import { KeyMark, MistakeMark } from "./economy-chart";
import { oneDecimal, shortMoney } from "./money";

/** Rounds a bar stands for: by the gap in gear, or one side's rounds with a full buy on both teams. */
export type RoundGroup = GearGroup | "CT" | "T";
export const groupTest = (group: RoundGroup) => (r: EconomyRound) =>
  group === "CT" || group === "T" ? r.side === group && r.us?.buy === "FULL_BUY" && r.them?.buy === "FULL_BUY" : r.group === group;

const GROUPS: GearGroup[] = ["pricier", "similar", "cheaper"];

/** The top of the screen: did gear decide the match, and where the team's money went wrong. */
export function EconomyStory({
  economy,
  breaks,
  early,
  missing,
  group,
  onGroup,
  steal: paid,
  selected,
  round,
  onRound,
  onHover,
}: {
  economy: Economy;
  breaks: EconomyBreak[];
  early: boolean;
  /** Rounds without data. */
  missing: string[];
  group: RoundGroup | null;
  onGroup: (group: RoundGroup | null) => void;
  /** Shown under the breaks. */
  steal: EconomySteal | null;
  selected: EconomyBreak | null;
  /** The chosen round. */
  round: number;
  onRound: (round: number) => void;
  /** Rounds to light up on the chart while the pointer rests on a row. */
  onHover: (rounds: ((r: EconomyRound) => boolean) | null) => void;
}) {
  const t = useT();
  const { groups, rounds } = economy;
  const verdict = gearVerdict(economy);
  const even = evenRounds(rounds);
  const shown = GROUPS.filter((g) => groups[g].total > 0);
  const longest = Math.max(12, ...shown.map((g) => groups[g].total), ...(even ? [even.CT.total, even.T.total] : []));
  const mistakes = breaks.some(isMistake);
  const none = breaks.length === 0 && !paid;
  const oneRound = breaks.every((b) => b.rounds.length === 1);

  const bar = (g: RoundGroup, { won, total }: { won: number; total: number }, label: string, side?: "CT" | "T") => (
    <button
      key={g}
      type="button"
      aria-pressed={group === g}
      aria-label={t("raport.ekonomia.groupShow", { label: side ? `${label} ${side}` : label, won, total })}
      onClick={() => onGroup(group === g ? null : g)}
      onPointerEnter={(e) => e.pointerType === "mouse" && onHover(groupTest(g))}
      onPointerLeave={() => onHover(null)}
      className="grid min-h-7 w-full max-h-10 grow grid-cols-[104px_minmax(0,1fr)_56px] items-center gap-x-2 rounded-md px-2 text-left transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)] pointer-coarse:min-h-11 pointer-coarse:max-h-none"
    >
      <span className="flex items-baseline justify-between gap-1 whitespace-nowrap text-[13px] font-medium text-[var(--text-secondary)]">
        <span className="truncate">{label}</span>
        {side && <b className={cn("font-mono font-bold", side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>{side}</b>}
      </span>
      <Tally won={won} total={total} longest={longest} />
    </button>
  );

  return (
    <div className={cn("grid border-b border-[var(--border)]", !none && "@[52rem]/studio:grid-cols-2")}>
      <div className={cn("flex flex-col gap-y-1.5 px-3 py-3 sm:px-5", none && "@[52rem]/studio:grid @[52rem]/studio:grid-cols-2 @[52rem]/studio:items-center @[52rem]/studio:gap-x-8")}>
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5">
            <h2 className="font-display text-xl font-bold leading-7 text-[var(--text-primary)] sm:text-[22px]">{t(`raport.ekonomia.verdict.${verdict.kind}`, { n: verdict.n, total: verdict.total })}</h2>
            <span className="flex items-center gap-x-2.5">
              {verdict.kind === "few" ? (
                <span className="text-sm text-[var(--text-secondary)]">{t("raport.ekonomia.verdictFew")}</span>
              ) : verdict.even && <span className="text-sm text-[var(--text-secondary)]">{t("raport.ekonomia.gearEven")}</span>}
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
        {/* The rows share the height of the list next to them. */}
        <div className="-mx-2 flex grow flex-col">
          {shown.map((g) => bar(g, groups[g], t(`raport.ekonomia.${g}`)))}
          {/* With gear out of the way: which side the match was lost on. */}
          {even && (
            <div className="mt-1 flex grow-[0.67] flex-col border-t border-[var(--border)] pt-1">
              {(["CT", "T"] as const).map((side) => bar(side, even[side], t("raport.ekonomia.evenRounds"), side))}
            </div>
          )}
        </div>
      </div>

      {!none && (
        <div className="flex flex-col border-[var(--border)] px-3 pb-2 pt-3 sm:px-5 @max-[52rem]/studio:border-t @[52rem]/studio:border-l">
          <h2 className="flex min-h-7 items-center font-display text-sm font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">{t(paid || !mistakes ? "raport.ekonomia.breaks.titleBoth" : "raport.ekonomia.breaks.title")}</h2>
          {breaks.length === 0 && (
            <p className="mt-1 flex min-h-8 items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Check className="h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden />
              {t("raport.ekonomia.breaks.none")}
            </p>
          )}
          <ul className="-mx-2 mt-1">
            {breaks.map((b) => (
              <Row
                key={b.rounds[0]}
                pressed={b === selected}
                wide={!oneRound}
                onClick={() => onRound(b.rounds[0])}
                onHover={(on) => onHover(on ? (r) => b.rounds.includes(r.number) || (r.number > b.rounds[0] && r.number <= b.rounds[0] + b.lostAfter) : null)}
                mark={<>{isMistake(b) ? <MistakeMark /> : <KeyMark className="mx-px" />}R{roundsLabel(b.rounds)}</>}
                className={isMistake(b) ? "text-[var(--warning)]" : "text-[var(--text-primary)]"}
              >
                <BreakText item={b} round={rounds.find((r) => r.number === b.rounds[0])!} />
              </Row>
            ))}
            {paid && (
              <Row
                pressed={paid.round === round}
                wide={!oneRound}
                onClick={() => onRound(paid.round)}
                onHover={(on) => onHover(on ? (r) => r.number === paid.round : null)}
                mark={<><Check className="-ml-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden />R{paid.round}</>}
                className="text-[var(--good)]"
              >
                <StealText item={paid} round={rounds.find((r) => r.number === paid.round)!} />
              </Row>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** One square is one round, the won ones first: both the share and the number of rounds can be compared at a glance. */
function Tally({ won, total, longest }: { won: number; total: number; longest: number }) {
  return (
    <>
      <span aria-hidden className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${longest}, minmax(0, 22px))` }}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={cn("h-3.5 rounded-[3px]", i < won ? "bg-[var(--accent-2)]" : "bg-[var(--surface-3)] shadow-[inset_0_0_0_1px_var(--border-hover)]")} />
        ))}
      </span>
      <span className="text-right font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
        {won}
        <span className="text-[var(--text-secondary)]">/{total}</span>
      </span>
    </>
  );
}

function Row({
  pressed,
  wide,
  onClick,
  onHover,
  mark,
  className,
  children,
}: {
  pressed: boolean;
  /** Room for several round numbers. */
  wide: boolean;
  onClick: () => void;
  onHover: (on: boolean) => void;
  mark: React.ReactNode;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={pressed}
        onClick={onClick}
        onPointerEnter={(e) => e.pointerType === "mouse" && onHover(true)}
        onPointerLeave={() => onHover(false)}
        className={cn(
          "grid min-h-11 w-full items-center gap-x-2 rounded-md px-2 py-0.5 text-left transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)]",
          wide ? "grid-cols-[80px_minmax(0,1fr)]" : "grid-cols-[54px_minmax(0,1fr)]"
        )}
      >
        <span className={cn("flex items-center gap-1.5 font-mono text-base font-semibold tabular-nums", className)}>{mark}</span>
        {children}
      </button>
    </li>
  );
}

function StealText({ item, round: { us, them } }: { item: EconomySteal; round: EconomyRound }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Lines
      title={t("raport.ekonomia.steal.title", { buy: t(`raport.ekonomia.buy.${item.buy}`) })}
      amount={us && them && <Versus us={us} them={them} ours={item.ours} theirs={item.theirs} />}
      tip={t("raport.ekonomia.steal.tip", { times: oneDecimal(item.theirs / item.ours, locale) })}
    />
  );
}

/** The mistake with its amounts, then the way out or what came of it. */
function BreakText({ item, round }: { item: EconomyBreak; round: EconomyRound }) {
  const t = useT();
  const locale = useLocale();
  const money = (v: number) => shortMoney(v, locale);
  const of = (have: number, need: number) => t("raport.ekonomia.breakOf", { have: money(have), need: money(need) });
  const { advice, us, them } = round;
  const after = item.lostAfter > 0 ? t(`raport.ekonomia.lostAfter.${pluralForm(locale, item.lostAfter)}`, { n: item.lostAfter }) : "";
  let title = "";
  let tip = "";
  let amount: React.ReactNode = null;
  if (item.kind === "player") {
    if (!advice) return null;
    const nameOf = (id?: string) => us?.players.find((p) => p.steamId === id)?.name ?? "";
    title = t(`raport.ekonomia.breakTitle.${advice.kind}`, { name: nameOf(advice.steamId) });
    tip = t(`raport.ekonomia.breakAdvice.${advice.kind}`, { amount: money(advice.amount), mate: nameOf(advice.mate) });
    amount = advice.kind === "save" ? of(advice.left, advice.amount) : money(advice.amount);
  } else {
    const buy = t(`raport.ekonomia.buy.${item.buy}`);
    const key = item.kind === "eco" && item.afterPistol ? "ecoPistol" : item.kind;
    title = t(`raport.ekonomia.breakTitle.${key}`, { buy: item.kind === "upset" ? buy.toLowerCase() : buy });
    if (item.kind === "upset") {
      tip = after;
      amount = us && them && (
        <Versus us={us} them={them} ours={item.ours} theirs={item.theirs} />
      );
    } else {
      tip = [t(`raport.ekonomia.breakAdvice.${item.kind}`, { next: item.rounds[0] + 1 }), after].join(", ");
      amount = <span title={t("raport.ekonomia.breakOfInfo")}>{t("raport.ekonomia.breakOfCash", { have: money(item.cash), need: money(item.need) })} <span className="font-sans text-[13px] font-normal text-[var(--text-secondary)]">{t("raport.ekonomia.breakOfFull")}</span></span>;
    }
  }
  return <Lines title={title} amount={amount} tip={tip} />;
}

function Lines({ title, amount, tip }: { title: string; amount: React.ReactNode; tip: string }) {
  return (
    <span className="min-w-0 leading-5">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <strong className="min-w-0 truncate text-[15px] font-semibold text-[var(--text-primary)]">{title}</strong>
        <span className="whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">{amount}</span>
      </span>
      <span className="block truncate text-[13px] leading-4 text-[var(--text-secondary)] first-letter:uppercase max-sm:whitespace-normal">{tip}</span>
    </span>
  );
}

/** Both teams' gear in the colours of their sides. */
function Versus({ us, them, ours, theirs }: { us: EconomyTeam; them: EconomyTeam; ours: number; theirs: number }) {
  const locale = useLocale();
  const color = (team: EconomyTeam) => (team.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]");
  return (
    <>
      <span className={color(us)}>{shortMoney(ours, locale)}</span> : <span className={color(them)}>{shortMoney(theirs, locale)}</span>
    </>
  );
}
