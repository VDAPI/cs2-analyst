"use client";

import { useEffect, useRef } from "react";
import { Pause, Play, Plus } from "lucide-react";
import { thrownIn } from "@/lib/canvas/board-draw";
import { MAX_STEPS, clockText, type BoardStep, type BoardUtility } from "@/lib/team/board";
import { NADE_VAR } from "@/components/team/play-map";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { NADE_KEY } from "./tool-rail";

const thrown = (steps: BoardStep[], at: number): BoardUtility[] => steps[at].items.flatMap((i) => (i.kind === "util" && thrownIn(steps, at, i.id) ? [i.type] : []));

/** The tactic in time: a stop per step on one line, play on the left, a new step on the right. */
export function StepAxis({
  steps,
  step,
  playing,
  onPick,
  onPlay,
  onAdd,
  className,
}: {
  steps: BoardStep[];
  step: number;
  playing: boolean;
  onPick: (step: number) => void;
  /** Null when nothing moves yet. */
  onPlay: (() => void) | null;
  /** Null when the viewer can't edit. */
  onAdd: (() => void) | null;
  className?: string;
}) {
  const t = useT();
  const open = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    open.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [step]);

  return (
    <div className={cn("flex min-w-0 items-center gap-2 px-2 sm:gap-4 sm:px-4", className)}>
      <button
        type="button"
        onClick={onPlay ?? undefined}
        disabled={!onPlay}
        aria-label={t(playing ? "teamTactics.pause" : "teamTactics.play")}
        title={`${t(playing ? "teamTactics.pause" : "teamTactics.play")} (Space)`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--accent-2)] text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-2-hover)] disabled:bg-[var(--surface-3)] disabled:text-[var(--text-tertiary)] focus-visible:shadow-[0_0_0_3px_var(--accent-2-glow)] focus-visible:outline-none"
      >
        {playing ? <Pause className="h-5 w-5 fill-current" aria-hidden /> : <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden />}
      </button>
      <div role="tablist" aria-label={t("teamTactics.steps")} className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
        {steps.map((s, i) => {
          const nades = thrown(steps, i);
          return (
            <button
              key={i}
              ref={i === step ? open : undefined}
              type="button"
              role="tab"
              aria-selected={i === step}
              onClick={() => onPick(i)}
              className="group/stop relative grid h-16 min-w-[60px] max-w-44 flex-1 grid-rows-[18px_20px_20px] justify-items-center rounded-md focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:h-[68px]"
            >
              <span className={cn("font-mono text-xs leading-[18px] tabular-nums", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{s.clock != null ? clockText(s.clock) : ""}</span>
              <span className="relative grid w-full place-items-center">
                {i > 0 && <span aria-hidden className={cn("absolute left-0 right-1/2 h-0.5", i <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                {i < steps.length - 1 && <span aria-hidden className={cn("absolute left-1/2 right-0 h-0.5", i < step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                <span
                  aria-hidden
                  className={cn(
                    "relative h-3 w-3 rounded-full",
                    i <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)] group-hover/stop:bg-[var(--text-tertiary)]",
                    i === step && "shadow-[0_0_0_3px_var(--surface-1),0_0_0_5px_var(--text-primary)]"
                  )}
                />
              </span>
              <span className={cn("flex max-w-full items-center gap-1 px-1 text-[13px] leading-5", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
                <span className="min-w-0 truncate">{s.name || i + 1}</span>
                {nades.length > 0 && (
                  <span aria-hidden className="hidden shrink-0 gap-0.5 font-mono text-xs font-bold sm:flex">
                    {nades.slice(0, 5).map((type, k) => (
                      <span key={k} style={{ color: NADE_VAR[type] }}>
                        {NADE_KEY[type]}
                      </span>
                    ))}
                    {nades.length > 5 && <span className="font-normal text-[var(--text-tertiary)]">+{nades.length - 5}</span>}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {onAdd && steps.length < MAX_STEPS && (
        <button
          type="button"
          onClick={onAdd}
          aria-label={t("teamTactics.newStep")}
          title={`${t("teamTactics.newStep")} (N)`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[var(--border-hover)] text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none"
        >
          <Plus className="h-5 w-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
