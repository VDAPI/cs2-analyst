"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clipDuration, type ClipSegment } from "@/lib/clips/clip";

/** Hold on the last frame before the clip starts over. */
const LOOP_HOLD_MS = 900;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );
}

/**
 * Plays a film in a loop. Position is film time in a ref, reported to
 * `onFrame` on every animation frame: nothing re-renders while it plays.
 * `hold`: stands still (a file is being recorded) and goes on afterwards.
 */
export function useClipPlayback(segments: ClipSegment[], { ready, autoPlay, hold = false }: { ready: boolean; autoPlay: boolean; hold?: boolean }, onFrame: (seconds: number) => void) {
  const duration = clipDuration(segments);
  const time = useRef(0);
  const [playing, setPlaying] = useState(false);

  // A new clip starts from its beginning.
  useEffect(() => {
    time.current = 0;
    if (ready) setPlaying(autoPlay);
  }, [segments, ready, autoPlay]);

  useEffect(() => {
    if (!ready) return;
    onFrame(time.current);
    if (!playing || hold) return;
    let raf = 0;
    let last = performance.now();
    let ended = time.current >= duration ? last - LOOP_HOLD_MS : 0;
    const step = (now: number) => {
      // A tab that was away continues where it stopped.
      const dt = Math.min(100, now - last) / 1000;
      last = now;
      if (time.current < duration) {
        time.current = Math.min(duration, time.current + dt);
        ended = time.current >= duration ? now : 0;
      } else if (now - ended >= LOOP_HOLD_MS) {
        time.current = 0;
      }
      onFrame(time.current);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ready, playing, hold, duration, onFrame]);

  const seek = useCallback(
    (seconds: number) => {
      time.current = Math.min(duration, Math.max(0, seconds));
      onFrame(time.current);
    },
    [duration, onFrame]
  );
  const toggle = useCallback(() => setPlaying((p) => !p), []);
  return { time, duration, playing, toggle, seek };
}
