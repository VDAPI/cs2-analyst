"use client";

import { useEffect } from "react";
import { useReducedMotion } from "@/components/clips/use-clip-playback";
import { useReplayPlayer, playhead } from "@/stores/replay-player";
import { useLive } from "../live/live-provider";
import { useClipOpen, useClipStore } from "./clip-store";

/** Plays the clip's range over and over on the big map while the panel is open. */
export function useClipLoop() {
  const open = useClipOpen();
  const reducedMotion = useReducedMotion();
  const live = useLive();
  const controller = live?.controller;
  const role = live?.view.role;

  // The team stands paused where the leader pressed "Klip". Before the loop moves anything.
  useEffect(() => {
    if (!open || !controller) return;
    controller.hold(true);
    return () => controller.hold(false);
  }, [open, controller]);

  // Back with the leader: playback is theirs now.
  useEffect(() => {
    if (role === "following") useClipStore.getState().close({ restore: false });
  }, [role]);

  useEffect(() => {
    if (!open) return;
    const start = useReplayPlayer.getState();
    const { range, round } = useClipStore.getState();
    // The film runs in real time, so the preview does too.
    start.setSpeed(1);
    if (range) start.seek(range.from);
    if (!reducedMotion) start.play();

    let was = !reducedMotion;
    let raf = requestAnimationFrame(function step() {
      const p = useReplayPlayer.getState();
      const { range: r } = useClipStore.getState();
      const at = playhead();
      if (r && p.round && p.status === "ready") {
        // Playback stops by itself at the end of the round.
        const ended = was && !p.playing && at >= p.round.endTick;
        if (ended || (p.playing && (at >= r.to || at < r.from))) {
          p.seek(r.from);
          if (ended) p.play();
        }
      }
      was = useReplayPlayer.getState().playing;
      raf = requestAnimationFrame(step);
    });
    // Another round on the screen: this clip is over.
    const stop = useReplayPlayer.subscribe((s) => {
      if (s.roundNumber !== round) useClipStore.getState().close();
    });
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, [open, reducedMotion]);

  // Leaving the page.
  useEffect(() => () => useClipStore.getState().close({ restore: false }), []);
}
