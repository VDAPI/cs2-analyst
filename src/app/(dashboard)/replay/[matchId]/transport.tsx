"use client";

import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useFollowingLive } from "@/components/replay/live/live";
import { useLocale, useT } from "@/lib/i18n/client";
import { clockAt, plantAt } from "@/lib/replay/clock";
import { aliveAt } from "@/lib/replay/round-state";
import { cn } from "@/lib/utils/cn";
import { SPEEDS, useReplayPlayer } from "@/stores/replay-player";
import { useReplayScreen } from "./replay-context";
import { focusRing, iconButton, sideText } from "./styles";

export const SEEK_S = 5;

function SeekButton({ dir }: { dir: 1 | -1 }) {
  const t = useT();
  const Icon = dir < 0 ? RotateCcw : RotateCw;
  const label = t(dir < 0 ? "replay2d.player.back5" : "replay2d.player.forward5");
  return (
    <button type="button" className={cn(iconButton, "relative")} aria-label={label} title={`${label} (${dir < 0 ? "←" : "→"}), ${t(dir < 0 ? "replay2d.player.prevEvent" : "replay2d.player.nextEvent")} (${dir < 0 ? "↑" : "↓"})`} onClick={() => useReplayPlayer.getState().seekBy(SEEK_S * dir)}>
      <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
      <span className="absolute font-mono text-[10px] font-bold" aria-hidden>
        {SEEK_S}
      </span>
    </button>
  );
}

export function Transport() {
  const t = useT();
  const playing = useReplayPlayer((s) => s.playing);
  const ready = useReplayPlayer((s) => s.status === "ready" && (s.round?.frames.length ?? 0) > 1);
  // With somebody leading, playing on one's own is the way out, not the main action.
  const following = useFollowingLive();
  const label = t(playing ? "replay2d.player.pause" : "replay2d.player.play");
  return (
    <div className="flex shrink-0 items-center gap-1">
      <SeekButton dir={-1} />
      <button
        type="button"
        onClick={() => useReplayPlayer.getState().togglePlay()}
        disabled={!ready}
        aria-label={label}
        title={label}
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40",
          following
            ? "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)]"
            : "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]",
          focusRing
        )}
      >
        {playing ? <Pause className="h-5 w-5 fill-current" aria-hidden /> : <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden />}
      </button>
      <SeekButton dir={1} />
    </div>
  );
}

/** The game's clock and how many are alive on each side. */
export function RoundClock({ className }: { className?: string }) {
  const t = useT();
  const { state } = useReplayScreen();
  const clock = useReplayPlayer((s) => (s.round ? clockAt(s.round, s.tick) : "–:––"));
  const planted = useReplayPlayer((s) => (s.round ? plantAt(s.round.bombEvents, s.tick) !== null : false));
  const alive = useReplayPlayer((s) => {
    if (!state || !s.round?.frames.length) return "";
    const n = aliveAt(state, s.tick);
    return `${n.CT}v${n.T}`;
  });
  const [ct, tSide] = alive.split("v");
  return (
    <div className={cn("w-[4.25rem] shrink-0 text-center font-mono leading-tight tabular-nums", className)} role="timer" aria-label={t("replay2d.player.clock")} aria-live="off">
      <div className={cn("text-xl font-semibold", planted ? "text-[var(--t-gold)]" : "text-[var(--text-primary)]")}>{clock}</div>
      {alive && (
        <div className="text-sm font-semibold">
          <span className={sideText.CT}>{ct}</span>
          <span className="font-normal text-[var(--text-tertiary)]">v</span>
          <span className={sideText.T}>{tSide}</span>
        </div>
      )}
    </div>
  );
}

function useSpeedLabel() {
  const comma = useLocale() === "pl";
  return (speed: number) => `${comma ? String(speed).replace(".", ",") : speed}×`;
}

/** Every speed side by side; `single`: one button that steps through them. */
export function SpeedControl({ single }: { single?: boolean }) {
  const t = useT();
  const fmt = useSpeedLabel();
  const speed = useReplayPlayer((s) => s.speed);
  const setSpeed = useReplayPlayer((s) => s.setSpeed);
  if (single) {
    // 1 → 2 → 4 → 0.5: faster first, that's what the button is for.
    const next = SPEEDS[(SPEEDS.findIndex((s) => s === speed) + 1) % SPEEDS.length];
    return (
      <button
        type="button"
        onClick={() => setSpeed(next)}
        aria-label={t("replay2d.player.speedNow", { speed: fmt(speed) })}
        className={cn("h-11 min-w-11 shrink-0 rounded-lg bg-[var(--surface-2)] px-1.5 font-mono text-sm text-[var(--text-primary)]", focusRing)}
      >
        {fmt(speed)}
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-label={t("replay2d.player.speed")} className="flex shrink-0 rounded-lg bg-[var(--surface-2)] p-0.5">
      {SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={s === speed}
          onClick={() => setSpeed(s)}
          className={cn(
            "h-9 min-w-10 rounded-md px-2 font-mono text-[13px] transition-colors",
            focusRing,
            s === speed ? "bg-[var(--surface-4)] text-[var(--text-primary)]" : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
          )}
        >
          {fmt(s)}
        </button>
      ))}
    </div>
  );
}
