"use client";

import { useContext, useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { edgeLimits, type ClipEdge } from "@/lib/clips/range";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { TICK_RATE } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { LINES_HEIGHT, TIMELINE_HEIGHT } from "../timeline/layout";
import { TimeScaleContext } from "../timeline/scale-context";
import { roundBounds, useClipStore } from "./clip-store";

/** Drawn width of a handle, px; it stands outside the range. */
const GRIP = 12;
/** What can be hit, px, and how much of it lies over the range. A mouse needs less, and the lines beside stay clickable. */
const TARGET = { finger: 44, mouse: 22 };
const INSIDE = 6;
/** Room beside the timeline a target may use. */
const OUTSIDE = 10;

/** The clip's range with its two handles, a child of <RoundTimeline>. */
export function ClipRange() {
  const scale = useContext(TimeScaleContext);
  const range = useClipStore((s) => s.range);
  const recording = useClipStore((s) => s.recording);
  if (!scale || !range) return null;
  const from = scale.tickToX(range.from);
  const to = scale.tickToX(range.to);
  return (
    <div className={cn("absolute inset-0 transition-opacity", recording && "pointer-events-none opacity-50")}>
      <div
        className="absolute top-0 border-y-2 border-[var(--accent-2)] bg-[var(--accent-2-muted)]"
        style={{ left: from, width: Math.max(1, to - from), height: LINES_HEIGHT }}
      />
      <Handle edge="from" x={from} />
      <Handle edge="to" x={to} />
    </div>
  );
}

function Handle({ edge, x }: { edge: ClipEdge; x: number }) {
  const t = useT();
  const scale = useContext(TimeScaleContext);
  const range = useClipStore((s) => s.range);
  const recording = useClipStore((s) => s.recording);
  const round = useReplayPlayer((s) => s.round);
  /** `shift`: ticks between the finger and the edge, so the handle doesn't jump under it. */
  const held = useRef<{ shift: number; play: boolean } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  if (!scale || !range || !round) return null;

  const tick = range[edge];
  const target = window.matchMedia("(any-pointer: coarse)").matches ? TARGET.finger : TARGET.mouse;
  const left =
    edge === "from"
      ? Math.max(-OUTSIDE, x - target + INSIDE)
      : Math.min(scale.width + OUTSIDE - target, x - INSIDE);
  const limits = edgeLimits(range, edge, roundBounds(round));
  const seconds = (at: number) => Math.round(((at - scale.start) / TICK_RATE) * 10) / 10;
  const perPx = (scale.end - scale.start) / Math.max(1, scale.width);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || held.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { shift: tick - e.clientX * perPx, play: useReplayPlayer.getState().playing };
    useClipStore.getState().drag(edge, tick);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h) return;
    const to = e.clientX * perPx + h.shift;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => useClipStore.getState().drag(edge, to));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    cancelAnimationFrame(frame.current);
    const { drag, settle } = useClipStore.getState();
    if (e.type === "pointerup") drag(edge, e.clientX * perPx + h.shift);
    settle(edge, h.play);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = (e.shiftKey ? 0.1 : 0.5) * TICK_RATE;
    const to = {
      ArrowLeft: tick - step,
      ArrowDown: tick - step,
      ArrowRight: tick + step,
      ArrowUp: tick + step,
      PageDown: tick - 2 * TICK_RATE,
      PageUp: tick + 2 * TICK_RATE,
      Home: limits.min,
      End: limits.max,
    }[e.key];
    if (to == null) return;
    e.preventDefault();
    // Not the player's ±5 s.
    e.stopPropagation();
    const play = useReplayPlayer.getState().playing;
    const { drag, settle } = useClipStore.getState();
    drag(edge, to);
    settle(edge, play);
  };

  return (
    <div
      role="slider"
      tabIndex={recording ? -1 : 0}
      aria-label={t(edge === "from" ? "replay2d.clips.from" : "replay2d.clips.to")}
      aria-valuemin={seconds(limits.min)}
      aria-valuemax={seconds(limits.max)}
      aria-valuenow={seconds(tick)}
      aria-valuetext={clockAt(round, tick)}
      aria-disabled={recording}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={onKeyDown}
      className={cn("group absolute top-0 cursor-ew-resize touch-none outline-none", !recording && "pointer-events-auto")}
      style={{ left, width: target, height: TIMELINE_HEIGHT }}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-0 flex items-center justify-center bg-[var(--accent-2)] group-hover:bg-[var(--accent-2-hover)] group-focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]",
          edge === "from" ? "rounded-l-md" : "rounded-r-md"
        )}
        style={{ left: (edge === "from" ? x - GRIP : x) - left, width: GRIP, height: LINES_HEIGHT }}
      >
        <span className="h-5 w-0.5 rounded-full bg-[var(--on-accent)]" />
      </span>
    </div>
  );
}
