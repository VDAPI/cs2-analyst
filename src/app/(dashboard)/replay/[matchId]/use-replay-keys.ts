"use client";

import { useEffect } from "react";
import { useReplayPlayer } from "@/stores/replay-player";
import { SEEK_S } from "./transport";
import { toggleFullscreen } from "./use-fullscreen";

/** Space play, ←/→ 5 s, Shift+←/→ round, F full screen, Esc deselects. */
export function useReplayKeys(stepRound: (dir: 1 | -1) => void, locked: boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu]")) return;
      const s = useReplayPlayer.getState();
      if (e.key === "f" || e.key === "F") {
        toggleFullscreen();
      } else if (e.key === "Escape") {
        s.setSelected(null);
      } else if (locked) {
        return;
      } else if (e.code === "Space") {
        // Space on a focused button presses that button.
        if (target instanceof HTMLElement && target.closest("button, a, [role=tab]")) return;
        e.preventDefault();
        s.togglePlay();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const dir = e.key === "ArrowLeft" ? -1 : 1;
        // Arrows move between the tabs of a focused tab list.
        if (!e.shiftKey && target instanceof HTMLElement && target.closest("[role=tab], [role=radio]")) return;
        e.preventDefault();
        if (e.shiftKey) stepRound(dir);
        else s.seekBy(SEEK_S * dir);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepRound, locked]);
}
