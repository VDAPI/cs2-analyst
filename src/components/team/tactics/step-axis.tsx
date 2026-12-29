"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Plus } from "lucide-react";
import { MAX_STEPS, clockText, type BoardStep } from "@/lib/team/board";
import { flights, throwsOf } from "@/lib/team/board-time";
import { NADE_VAR } from "@/components/team/play-map";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { axisDots } from "./axis-dots";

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
  const list = useRef<HTMLDivElement>(null);
  /** Width of a stop, px: how far apart two grenades are drawn. */
  const [stop, setStop] = useState(100);
  /** Steps hidden past an edge: the line fades out there. */
  const [more, setMore] = useState({ left: false, right: false });
  const look = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const next = { left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 };
    setMore((had) => (had.left === next.left && had.right === next.right ? had : next));
    setStop(el.scrollWidth && el.firstElementChild ? Math.round(el.firstElementChild.clientWidth / steps.length) : 100);
  }, [steps.length]);
  useEffect(() => {
    open.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [step]);
  useEffect(() => {
    const ro = new ResizeObserver(look);
    if (list.current) ro.observe(list.current);
    return () => ro.disconnect();
  }, [look]);

  return (
    <div className={cn("flex min-w-0 items-center gap-2 px-1.5 sm:gap-4 sm:px-4", className)}>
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
      <div
        ref={list}
        onScroll={look}
        className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]"
        style={more.left || more.right ? { maskImage: `linear-gradient(to right, ${more.left ? "transparent, black 36px" : "black"}, ${more.right ? "black calc(100% - 36px), transparent" : "black"})` } : undefined}
      >
        <div role="tablist" aria-label={t("teamTactics.steps")} className="relative flex w-full min-w-fit" style={{ maxWidth: steps.length * 200 }}>
        {steps.map((s, i) => {
          const air = flights(steps, i);
          const length = lengthOf(i, steps.length);
          const dots = axisDots(
            throwsOf(steps, i).map((n) => ({ type: n.type, x: (n.clock != null ? 0.05 + (air.get(n.id)?.start ?? 0) * 0.9 : 0.09) * length * stop })),
            { from: i === step ? 10 : 7, to: i < steps.length - 1 ? stop - (i + 1 === step ? 10 : 7) : length * stop }
          );
          return (
            <button
              key={i}
              ref={i === step ? open : undefined}
              type="button"
              role="tab"
              aria-selected={i === step}
              onClick={() => onPick(i)}
              className="group/stop relative grid h-16 min-w-12 flex-1 basis-0 grid-rows-[18px_18px_28px] sm:min-w-[60px] sm:grid-rows-[18px_20px_20px] justify-items-center rounded-md focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:h-[68px]"
            >
              <span className={cn("font-mono text-xs leading-[18px] tabular-nums", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{s.clock != null ? clockText(s.clock) : ""}</span>
              <span className="relative grid w-full place-items-center">
                {i > 0 && <span aria-hidden className={cn("absolute left-0 right-1/2 h-0.5", i <= step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                {i < steps.length - 1 && <span aria-hidden className={cn("absolute left-1/2 right-0 h-0.5", i < step ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]")} />}
                {/* Every grenade where it is thrown, on the way to the next stop; thrown together they are one mark with their number. */}
                {dots.map((d, k) => (
                  <span
                    key={k}
                    aria-hidden
                    className={cn("absolute z-[1] -translate-x-1/2 rounded-full font-mono text-xs font-bold leading-4 shadow-[0_0_0_2px_var(--surface-1)]", d.n > 1 ? "h-4 w-4 text-center text-[var(--on-accent)]" : "h-2 w-2")}
                    style={{ background: d.type ? NADE_VAR[d.type] : "var(--text-secondary)", left: `calc(50% + ${d.x.toFixed(1)}px)` }}
                  >
                    {d.n > 1 && d.n}
                  </span>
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
              <span className={cn("max-w-full text-xs leading-[13px] sm:px-1 sm:text-[13px] sm:leading-5", i === step ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
                <span className="line-clamp-2 sm:line-clamp-1">{s.name || i + 1}</span>
              </span>
            </button>
          );
        })}
        <span ref={head} hidden aria-hidden className="pointer-events-none absolute left-0 top-[16px] h-[22px] sm:top-[17px] w-0.5 -translate-x-1/2 bg-[var(--text-primary)]" />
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
