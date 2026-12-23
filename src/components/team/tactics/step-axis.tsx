"use client";

import { useEffect, useRef } from "react";
import { Pause, Play, Plus } from "lucide-react";
import { MAX_STEPS, clockText, type BoardStep } from "@/lib/team/board";
import { flights, throwsOf } from "@/lib/team/board-time";
import { NADE_VAR } from "@/components/team/play-map";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Half a stop is all the last step has to the right of its dot. */
const lengthOf = (step: number, count: number) => (step < count - 1 ? 1 : 0.46);

/** Puts the playhead where the playback is; called on every frame, so it goes past React. */
export function movePlayhead(head: HTMLElement | null, frame: { step: number; t: number } | null, count: number) {
  if (!head) return;
  head.hidden = !frame;
  if (frame) head.style.transform = `translateX(${(((frame.step + 0.5 + frame.t * lengthOf(frame.step, count)) * (head.parentElement?.scrollWidth ?? 0)) / count).toFixed(1)}px)`;
}

/** The tactic in time: a stop per step on one line, play on the left, a new step on the right. */
export function StepAxis({
  steps,
  step,
  playing,
  onPick,
  onPlay,
  onAdd,
  head,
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
  /** The playhead, for `movePlayhead`. */
  head: React.Ref<HTMLSpanElement>;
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
      <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
        <div role="tablist" aria-label={t("teamTactics.steps")} className="relative flex w-full min-w-fit" style={{ maxWidth: steps.length * 200 }}>
        {steps.map((s, i) => {
          const nades = throwsOf(steps, i);
          const air = flights(steps, i);
          return (
            <button
              key={i}
              ref={i === step ? open : undefined}
              type="button"
              role="tab"
              aria-selected={i === step}
              onClick={() => onPick(i)}
              className="group/stop relative grid h-16 min-w-[60px] flex-1 basis-0 grid-rows-[18px_20px_20px] justify-items-center rounded-md focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:h-[68px]"
            >
              <span className={cn("font-mono text-xs leading-[18px] tabular-nums", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{s.clock != null ? clockText(s.clock) : ""}</span>
              <span className="relative grid w-full place-items-center">
                {i > 0 && <span aria-hidden className={cn("absolute left-0 right-1/2 h-0.5", i <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                {i < steps.length - 1 && <span aria-hidden className={cn("absolute left-1/2 right-0 h-0.5", i < step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                {/* Every grenade where it is thrown, on the way to the next stop. */}
                {nades.map((n) => (
                  <span key={n.id} aria-hidden className="absolute z-[1] h-2 w-2 -translate-x-1/2 rounded-full shadow-[0_0_0_2px_var(--surface-1)]" style={{ background: NADE_VAR[n.type], left: `${50 + (n.clock != null ? 5 + (air.get(n.id)?.start ?? 0) * 90 : 9) * lengthOf(i, steps.length)}%` }} />
                ))}
                <span
                  aria-hidden
                  className={cn(
                    "relative h-3 w-3 rounded-full",
                    i <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)] group-hover/stop:bg-[var(--text-tertiary)]",
                    i === step && "shadow-[0_0_0_3px_var(--surface-1),0_0_0_5px_var(--text-primary)]"
                  )}
                />
              </span>
              <span className={cn("max-w-full px-1 text-[13px] leading-5", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
                <span className="block truncate">{s.name || i + 1}</span>
              </span>
            </button>
          );
        })}
        <span ref={head} hidden aria-hidden className="pointer-events-none absolute left-0 top-[17px] h-[22px] w-0.5 -translate-x-1/2 bg-[var(--text-primary)]" />
        </div>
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
