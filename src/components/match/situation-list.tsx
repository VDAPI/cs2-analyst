"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { InsightView, SituationView } from "./situation-view";

const TONE: Record<InsightView["tone"], string> = {
  mistake: "text-[var(--mistake)]",
  good: "text-[var(--accent-2)]",
  plain: "text-[var(--text-primary)]",
};

/**
 * One line beside the clip: how many costly situations had the cause, its
 * name, one piece of advice, one number of the match and its rounds. On a
 * phone the number and the rounds of the picked one stand under the clip (`InsightDetails`), so the clip
 * starts on the first screen.
 */
export function InsightItem({
  insight,
  situations,
  picked,
  shown,
  pointed,
  tour,
  proTour,
  onPick,
  onPoint,
}: {
  insight: InsightView;
  situations: Map<string, SituationView>;
  picked: boolean;
  /** Key of the situation on the clip. */
  shown: string;
  /** The round pointed at on the line belongs to it. */
  pointed: boolean;
  /** First item: the report guide points at its advice. */
  tour: boolean;
  proTour: boolean;
  /** Without a key: the cause itself. */
  onPick: (key?: string) => void;
  onPoint: (on: boolean) => void;
}) {
  return (
    <article
      onPointerEnter={(e) => e.pointerType === "mouse" && onPoint(true)}
      onPointerLeave={() => onPoint(false)}
      className={cn(
        "relative flex min-w-0 flex-col justify-center border-b border-[var(--border)] px-3 py-2.5 sm:py-3 transition-colors duration-150 sm:px-5 @[60rem]/studio:border-r",
        picked ? "bg-[var(--surface-2)] shadow-[inset_3px_0_0_var(--accent)]" : pointed ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"
      )}
    >
      <div className={cn("flex min-w-0 gap-3 @[60rem]/studio:items-start", !picked && "items-center")}>
      <span className="w-12 shrink-0 text-center">
        <b className={cn("block font-mono text-[28px] font-bold leading-none sm:text-[34px] tracking-[-0.06em]", TONE[insight.tone])}>{insight.count}</b>
        {insight.of != null && <OutOf n={insight.of} />}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-lg font-semibold leading-tight @[60rem]/studio:text-xl">
          <button
            type="button"
            onClick={() => onPick()}
            aria-pressed={picked}
            className="block w-full truncate text-left focus-visible:outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
          >
            {insight.name}
          </button>
        </h3>
        <div>
          <p data-tour={tour ? "advice" : undefined} data-testid="insight-advice" className="mt-0.5 text-[15px] leading-snug text-[var(--text-primary)]">
            {insight.advice}
          </p>
          <InsightDetails insight={insight} situations={situations} shown={picked ? shown : null} proTour={proTour} onPick={onPick} className="hidden @[60rem]/studio:block" />
        </div>
      </div>
      </div>
    </article>
  );
}

/** The number of a line and its rounds. */
export function InsightDetails({
  insight: { number, keys },
  situations,
  shown,
  proTour,
  onPick,
  className,
}: {
  insight: InsightView;
  situations: Map<string, SituationView>;
  shown: string | null;
  proTour: boolean;
  onPick: (key: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      {number && (
        <p data-tour={proTour ? "vs-pro" : undefined} className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-[13px] text-[var(--text-secondary)]">
          {number.label}
          <b className="font-mono text-[15px] font-semibold text-[var(--text-primary)]">{number.value}</b>
          {number.beside && (
            <span>
              {number.beside.label} <span className="font-mono text-[var(--text-primary)]">{number.beside.value}</span>
            </span>
          )}
        </p>
      )}
      <RoundChips keys={keys} situations={situations} shown={shown} onPick={onPick} className="mt-2" />
    </div>
  );
}

function OutOf({ n }: { n: number }) {
  const t = useT();
  return <span className="mt-0.5 block font-mono text-xs leading-4 sm:mt-1 text-[var(--text-secondary)]">{t("raport.gora.outOf", { n })}</span>;
}

/** Rounds of a cause, one tap each; many of them scroll inside the strip. */
export function RoundChips({
  keys,
  situations,
  shown,
  onPick,
  className,
}: {
  keys: string[];
  situations: Map<string, SituationView>;
  shown: string | null;
  onPick: (key: string) => void;
  className?: string;
}) {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  // Bring the shown one into view without moving the page.
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.clientWidth) / 2;
  }, [shown]);
  return (
    <div
      ref={strip}
      role="group"
      aria-label={t("raport.gora.pickRound")}
      className={cn("relative z-[1] -mx-0.5 flex gap-1.5 overflow-x-auto p-0.5 [scrollbar-width:none]", className)}
    >
      {keys.map((k) => {
        const s = situations.get(k) as SituationView;
        return (
          <button
            key={k}
            type="button"
            aria-pressed={k === shown}
            aria-label={t("raport.gora.roundAria", { round: s.round, time: s.time })}
            onClick={() => onPick(k)}
            className="h-7 min-w-9 shrink-0 rounded-md bg-[var(--surface-3)] px-1.5 font-mono text-[13px] font-semibold tabular-nums text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none aria-pressed:bg-[var(--text-primary)] aria-pressed:text-[var(--on-accent)] pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            R{s.round}
          </button>
        );
      })}
    </div>
  );
}
