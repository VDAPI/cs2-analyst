"use client";

import { useImperativeHandle, useRef, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { Bomb, Scissors } from "lucide-react";
import { clipDuration, type ClipSegment, type ClipShare } from "@/lib/clips/clip";
import type { FilmMark } from "@/lib/clips/range";
import { TICK_RATE } from "@/lib/replay/types";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export interface ClipTrackHandle {
  /** Moves the playhead; called on every frame, so it writes styles directly. */
  show: (seconds: number) => void;
}

/** Width of a cut between two segments, px. */
const CUT = 36;
const KEY_STEP_S = 1;

/** "9,0" ("9.0" in English). */
export const clipSeconds = (s: number, locale: string) => (locale === "pl" ? s.toFixed(1).replace(".", ",") : s.toFixed(1));

const leftOf = (tick: number, s: ClipSegment) => `${((tick - s.from) / (s.to - s.from)) * 100}%`;

/** The clip's timeline: its segments with the seconds cut out between them, kills, the defuse and a mistake. */
export function ClipTrack({
  clip,
  marks,
  moment = false,
  onSeek,
  ref,
}: {
  clip: ClipShare;
  /** Null while the round is loading. */
  marks: FilmMark[] | null;
  /** The clip is the seconds around one shared moment: marks it. */
  moment?: boolean;
  onSeek: (seconds: number) => void;
  ref: Ref<ClipTrackHandle>;
}) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const now = useRef(0);
  const { segments, defuse } = clip;
  const duration = clipDuration(segments);
  const cuts = segments.length - 1;
  const starts = segments.map((_, i) => clipDuration(segments.slice(0, i)));

  useImperativeHandle(
    ref,
    () => ({
      show(seconds) {
        now.current = seconds;
        const el = root.current;
        if (!el) return;
        const passed = Math.max(0, starts.findLastIndex((s) => s <= seconds));
        el.style.setProperty("--t", String(seconds));
        el.style.setProperty("--cuts", String(passed));
        const whole = String(Math.floor(seconds));
        if (el.dataset.at === whole) return;
        el.dataset.at = whole;
        el.setAttribute("aria-valuenow", whole);
        el.setAttribute("aria-valuetext", t("replay2d.moments.seekValue", { at: clipSeconds(seconds, locale), total: clipSeconds(duration, locale) }));
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `starts` follows `segments`
    [segments, duration, t, locale]
  );

  function seekTo(e: PointerEvent<HTMLDivElement>) {
    const bars = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-segment]")];
    const boxes = bars.map((b) => b.getBoundingClientRect());
    let i = boxes.findIndex((b) => e.clientX <= b.right);
    if (i < 0) i = boxes.length - 1;
    const share = Math.min(1, Math.max(0, (e.clientX - boxes[i].left) / boxes[i].width));
    onSeek(starts[i] + (share * (segments[i].to - segments[i].from)) / TICK_RATE);
  }

  function onKeyDown(e: KeyboardEvent) {
    const to = {
      ArrowLeft: now.current - KEY_STEP_S,
      ArrowRight: now.current + KEY_STEP_S,
      Home: 0,
      End: duration,
    }[e.key];
    if (to == null) return;
    e.preventDefault();
    onSeek(to);
  }

  return (
    <div
      ref={root}
      role="slider"
      tabIndex={0}
      aria-label={t("replay2d.moments.seek")}
      aria-valuemin={0}
      aria-valuemax={Math.ceil(duration)}
      aria-valuenow={0}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        seekTo(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seekTo(e)}
      className="group relative flex h-11 min-w-0 flex-1 cursor-pointer touch-none select-none items-center outline-none"
    >
      {segments.map((s, i) => {
        const length = (s.to - s.from) / TICK_RATE;
        const cutS = i > 0 ? Math.round((s.from - segments[i - 1].to) / TICK_RATE) : 0;
        return (
          <div key={s.from} className="contents">
            {i > 0 && (
              <span
                title={t("replay2d.moments.cut", { n: cutS })}
                style={{ width: CUT }}
                className="relative flex h-full shrink-0 items-center justify-center text-[var(--text-secondary)]"
              >
                <span aria-hidden className="absolute inset-x-1 border-t-2 border-dotted border-[var(--text-disabled)]" />
                <Scissors aria-hidden className="relative h-3.5 w-5 bg-[var(--surface-1)] px-0.5" />
                <span className="absolute top-[31px] whitespace-nowrap font-mono text-xs leading-none">{cutS} s</span>
              </span>
            )}
            <span data-segment style={{ flex: `${s.to - s.from} 0 0` }} className="relative h-1.5 rounded-full bg-[var(--surface-4)]">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]"
                style={{ width: `calc(clamp(0, (var(--t, 0) - ${starts[i]}) / ${length}, 1) * 100%)` }}
              />
              {marks
                ?.filter((m) => m.tick >= s.from && m.tick <= s.to)
                .map((m, k) => (
                  <span
                    key={k}
                    style={{ left: leftOf(m.tick, s) }}
                    className={cn("absolute -top-4 h-3 w-[3px] -translate-x-1/2 rounded-sm", m.side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")}
                  />
                ))}
              {(moment || clip.kind === "finding") && clip.focus >= s.from && clip.focus <= s.to && (
                <span
                  style={{ left: leftOf(clip.focus, s) }}
                  className={cn("absolute -top-4 h-3 w-[3px] -translate-x-1/2 rounded-sm", moment ? "bg-[var(--accent-2)]" : "bg-[var(--mistake)]")}
                />
              )}
              {defuse != null && defuse >= s.from && defuse <= s.to && (
                <Bomb aria-hidden style={{ left: leftOf(defuse, s) }} className="absolute -top-[19px] h-3.5 w-3.5 -translate-x-[11px] text-[var(--good)]" />
              )}
            </span>
          </div>
        );
      })}
      <span
        aria-hidden
        className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-[3px] border-[var(--accent)] bg-[var(--text-primary)] group-focus-visible:shadow-[0_0_0_4px_var(--accent-glow)]"
        style={{ left: `calc(var(--t, 0) / ${duration} * (100% - ${cuts * CUT}px) + var(--cuts, 0) * ${CUT}px)` }}
      />
    </div>
  );
}
