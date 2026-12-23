"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Play } from "lucide-react";
import type { ClipSource } from "./situation-board";
import type { InsightNumber } from "./situation-metric";
import type { SituationView } from "./situation-view";
import { Nums } from "./situation-parts";
import { SituationPreview } from "./situation-preview";
import type { Cause } from "@/lib/findings/causes";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export interface InsightView {
  cause: Cause;
  name: string;
  advice: string;
  /** Null when it would only repeat the count. */
  number: InsightNumber | null;
  /** Keys of its costly situations, in time order. */
  keys: string[];
  /** The one the card opens on. */
  shown: string;
}

/**
 * One of the three conclusions: a frame of the clip, the cause, how many
 * costly situations had it, one piece of advice, one number and its rounds.
 * Below 1024 px it is an accordion row of 60 px until opened.
 */
export function SituationCard({
  insight,
  situations,
  total,
  source,
  open,
  wide,
  tour,
  proTour,
  onToggle,
  onWatch,
}: {
  insight: InsightView;
  situations: Map<string, SituationView>;
  total: number;
  source: ClipSource;
  open: boolean;
  /** The only card: picture and text side by side. */
  wide: boolean;
  /** First card: the report guide points at its advice and picture. */
  tour: boolean;
  proTour: boolean;
  onToggle: () => void;
  onWatch: (key: string) => void;
}) {
  const t = useT();
  const [key, setKey] = useState(insight.shown);
  const [playing, setPlaying] = useState(false);
  const rounds = useRef<HTMLDivElement>(null);
  const s = situations.get(key) ?? (situations.get(insight.shown) as SituationView);
  const row = s.rows.find((r) => r.cause === insight.cause) ?? s.rows[0];

  // Many rounds scroll inside the strip; bring the shown one into view without moving the page.
  useEffect(() => {
    const strip = rounds.current;
    const on = strip?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (strip && on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.clientWidth) / 2;
  }, [open]);

  const count = (
    <span className="shrink-0 font-mono text-sm text-[var(--text-secondary)]">
      <b className="text-[28px] font-bold leading-none text-[var(--mistake)]">{insight.keys.length}</b> {total > insight.keys.length && t("raport.gora.outOf", { n: total })}
    </span>
  );

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)] transition-colors duration-150 lg:hover:border-[var(--border-hover)]",
        wide && "lg:grid lg:grid-cols-2"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[60px] items-center gap-3 px-3.5 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:hidden"
      >
        <span className="min-w-[76px]">{count}</span>
        <span className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{insight.name}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>

      <button
        type="button"
        data-tour={tour ? "clip" : undefined}
        data-testid="insight-clip"
        onClick={() => onWatch(s.key)}
        onPointerEnter={(e) => e.pointerType === "mouse" && setPlaying(true)}
        onPointerLeave={() => setPlaying(false)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setPlaying(true)}
        onBlur={() => setPlaying(false)}
        aria-label={t("raport.gora.openClip", { cause: insight.name, round: s.round, time: s.time })}
        className={cn("group w-full text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:block", !open && "hidden")}
      >
        <SituationPreview
          matchId={source.matchId}
          mapName={source.mapName}
          mapConfig={source.mapConfig}
          share={source.share}
          steamId={source.steamId}
          round={s.round}
          tick={row.still.tick}
          target={row.still.target}
          severity={s.clip.severity}
          playing={playing}
          className={cn("pointer-events-none h-[190px] sm:h-[280px]", wide ? "lg:h-[240px]" : "lg:h-[clamp(200px,calc(100dvh_-_552px),360px)]")}
        />
        <span className="flex h-12 items-center gap-2.5 bg-[var(--surface-2)] pl-2 pr-3 text-sm text-[var(--text-secondary)]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-4)] text-[var(--text-primary)] transition-colors duration-150 group-hover:bg-[var(--accent)] group-hover:text-[var(--on-accent)] group-focus-visible:bg-[var(--accent)] group-focus-visible:text-[var(--on-accent)]">
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
          </span>
          <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)]">
            R{s.round} {s.time}
          </span>
          <span className="min-w-0 truncate">
            <Nums>{row.fact}</Nums>
          </span>
        </span>
      </button>

      <div className={cn("flex min-w-0 flex-1 flex-col lg:flex", !open && "hidden")}>
        <div className="flex flex-1 flex-col gap-1.5 px-3.5 pb-3 pt-3 lg:px-4">
          <div className="hidden items-baseline justify-between gap-2 lg:flex">
            <h3 className="min-w-0 truncate font-display text-xl font-semibold" title={insight.name}>
              {insight.name}
            </h3>
            {count}
          </div>
          <p data-tour={tour ? "advice" : undefined} data-testid="insight-advice" className="text-[15px] leading-snug text-[var(--text-primary)]">
            {insight.advice}
          </p>
          {insight.number && <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 pt-1" data-tour={proTour ? "vs-pro" : undefined}>
            <span className="min-w-0 text-[13px] text-[var(--text-tertiary)]">{insight.number.label}</span>
            <span className="flex items-baseline gap-2 text-[13px] text-[var(--text-secondary)]">
              <b className="font-mono text-lg font-semibold leading-6 text-[var(--text-primary)]">{insight.number.value}</b>
              {insight.number.beside && (
                <span>
                  {insight.number.beside.label} <span className="font-mono text-[var(--text-primary)]">{insight.number.beside.value}</span>
                </span>
              )}
            </span>
          </div>}
        </div>
        {insight.keys.length > 1 && <div ref={rounds} role="group" aria-label={t("raport.gora.pickTitle")} className="relative flex overflow-x-auto border-t border-[var(--border)] [scrollbar-width:none]">
          {insight.keys.map((k) => {
            const x = situations.get(k) as SituationView;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={k === s.key}
                aria-label={t("raport.gora.roundAria", { round: x.round, time: x.time })}
                onClick={() => setKey(k)}
                className="h-12 min-w-[52px] flex-1 whitespace-nowrap border-l border-[var(--border)] px-0.5 text-center font-mono text-sm font-semibold leading-tight text-[var(--text-secondary)] transition-colors duration-150 first:border-l-0 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none aria-pressed:bg-[var(--accent-muted)] aria-pressed:text-[var(--text-primary)]"
              >
                R{x.round}
                <span className="block text-xs font-normal tracking-tight [word-spacing:-0.3em]">{x.time}</span>
              </button>
            );
          })}
        </div>}
      </div>
    </article>
  );
}
