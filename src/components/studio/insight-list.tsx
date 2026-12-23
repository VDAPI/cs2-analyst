"use client";

import { useId } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { AxisRound, Insight } from "@/lib/studio/rounds";
import { KeyBadge } from "./key-badge";
import { SIDE_VAR, toneStyle } from "./tones";

interface InsightListProps {
  insights: Insight[];
  rounds: AxisRound[];
  /** Badge number of the open insight. */
  openNr: number | null;
  currentRound: number;
  /** Row or (i): open this insight, or close it with null. */
  onInsight: (nr: number | null) => void;
  /** Round number inside a row. */
  onRound: (round: number, nr: number) => void;
}

/** The few things that matter: one number, one title, who, which rounds. Advice waits under (i). */
export function InsightList({ insights, rounds, openNr, currentRound, onInsight, onRound }: InsightListProps) {
  const won = new Map(rounds.map((r) => [r.nr, r.won]));
  return (
    <ol className="divide-y divide-[var(--border)]">
      {insights.map((insight) => (
        <InsightRow
          key={insight.nr}
          insight={insight}
          open={insight.nr === openNr}
          currentRound={currentRound}
          won={won}
          onInsight={onInsight}
          onRound={onRound}
        />
      ))}
    </ol>
  );
}

function InsightRow({
  insight,
  open,
  currentRound,
  won,
  onInsight,
  onRound,
}: Pick<InsightListProps, "currentRound" | "onInsight" | "onRound"> & {
  insight: Insight;
  open: boolean;
  won: Map<number, boolean>;
}) {
  const t = useT();
  const adviceId = useId();
  return (
    <li
      style={toneStyle(insight.tone)}
      className={cn(
        "relative grid min-h-[clamp(84px,11vh,132px)] grid-cols-[80px_minmax(0,1fr)_44px] content-center items-center gap-x-2 gap-y-1.5 py-3 pl-3 sm:grid-cols-[84px_minmax(0,1fr)_auto_44px] @[72rem]/studio:grid-cols-[100px_minmax(0,24rem)_minmax(auto,1fr)_44px] sm:gap-x-2.5 @[72rem]/studio:gap-x-3.5 sm:gap-y-2 sm:py-2.5 sm:pl-5 sm:pr-3",
        open ? "bg-[var(--surface-2)]" : "hover:bg-[rgba(190,160,255,0.03)]"
      )}
    >
      <div className="row-span-3 self-start whitespace-nowrap sm:row-span-2 sm:self-center">
        <b
          className={cn(
            "block font-mono font-semibold leading-none tracking-[-0.05em] tabular-nums text-[var(--c)]",
            insight.value.length > 4 ? "text-2xl" : "text-[30px] sm:text-4xl sm:leading-none"
          )}
        >
          {insight.value}
        </b>
        {insight.compare && <span className="mt-1.5 block font-mono text-[13px] leading-none text-[var(--text-secondary)]">{insight.compare}</span>}
      </div>

      <h3 className="flex min-w-0 items-start gap-2 font-display text-base font-semibold leading-tight sm:col-span-2 sm:text-[17px]">
        <KeyBadge nr={insight.nr} tone={insight.tone} />
        <span className="min-w-0">{insight.title}</span>
      </h3>

      {insight.advice ? (
        <button
          type="button"
          onClick={() => onInsight(open ? null : insight.nr)}
          aria-expanded={open}
          aria-controls={adviceId}
          aria-label={t(open ? "studio.hideAdvice" : "studio.showAdvice", { title: insight.title })}
          className="group/i row-span-2 grid h-11 w-11 place-items-center self-center justify-self-center focus-visible:outline-none after:absolute after:inset-0 after:content-['']"
        >
          <span
            aria-hidden
            className={cn(
              "grid h-[22px] w-[22px] place-items-center rounded-full border font-mono text-[13px] font-medium leading-none group-focus-visible/i:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--accent)]",
              open
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                : "border-[var(--text-tertiary)] text-[var(--text-secondary)] group-hover/i:border-[var(--text-primary)] group-hover/i:text-[var(--text-primary)]"
            )}
          >
            {open ? <X className="h-3.5 w-3.5" strokeWidth={2.5} /> : "i"}
          </span>
        </button>
      ) : (
        <span className="row-span-2" />
      )}

      <p className="flex min-w-0 items-baseline gap-2 text-sm text-[var(--text-secondary)]">
        {insight.side && (
          <b className="font-mono text-[13px] font-semibold" style={{ color: SIDE_VAR[insight.side] }}>
            {insight.side}
          </b>
        )}
        <span className="line-clamp-2 min-w-0 sm:line-clamp-1">{insight.who}</span>
      </p>

      <div className="relative z-[1] col-span-2 col-start-2 mt-1 flex flex-wrap gap-1 sm:max-w-[156px] pointer-coarse:sm:max-w-[188px] sm:col-span-1 sm:col-start-3 sm:mt-0 pointer-fine:@[72rem]/studio:grid pointer-fine:@[72rem]/studio:grid-cols-[repeat(5,28px)]">
        {insight.rounds.map((nr) => (
          <button
            key={nr}
            type="button"
            onClick={() => onRound(nr, insight.nr)}
            aria-label={t(won.get(nr) ? "studio.roundWon" : "studio.roundLost", { nr })}
            aria-current={nr === currentRound || undefined}
            className={cn(
              "relative grid h-[34px] w-11 place-items-center rounded font-mono text-sm tabular-nums after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:h-[26px] sm:w-7 sm:text-[13px] pointer-coarse:h-[34px] pointer-coarse:w-11",
              won.get(nr)
                ? "bg-[var(--accent-2)] font-semibold text-[var(--on-accent)]"
                : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
              nr === currentRound
                ? "outline outline-2 outline-offset-1 outline-[var(--text-primary)]"
                : "hover:shadow-[0_0_0_2px_var(--c)]"
            )}
          >
            {nr}
          </button>
        ))}
      </div>

      {insight.advice && (
        <p
          id={adviceId}
          hidden={!open}
          className="col-span-full mr-3 border-t border-[var(--border-hover)] pt-2 text-sm leading-snug sm:col-start-2 sm:mr-0"
        >
          {insight.advice}
        </p>
      )}
    </li>
  );
}

/** What a shut insights panel shows: badge + number of each insight. */
export function InsightSummary({ insights, stacked }: { insights: Insight[]; stacked?: boolean }) {
  return insights.map((i) => (
    <span key={i.nr} className={cn("flex items-center gap-1.5", stacked && "flex-col gap-1")}>
      <KeyBadge nr={i.nr} tone={i.tone} className="h-[18px] w-[18px] text-xs" />
      {i.value}
    </span>
  ));
}
