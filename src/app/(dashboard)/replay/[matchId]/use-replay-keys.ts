"use client";

import { useEffect, useMemo } from "react";
import { goBefore, LEAD, useAim } from "@/components/replay/timeline/aim";
import { listedMoments, roundEvents, stepEvent } from "@/lib/replay/round-state";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { useReplayScreen } from "./replay-context";
import { SEEK_S } from "./transport";
import { toggleFullscreen } from "./use-fullscreen";

/** Widgets that move with the arrow keys themselves. */
const OWN_ARROWS = "[role=tab], [role=radio], [role=listbox], [role=separator], [aria-haspopup]";

/** Up and down scroll the list the focus is in, when there is anything to scroll. */
function scrollsInside(el: Element | null): boolean {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true;
  }
  return false;
}

/** Space play, ←/→ 5 s, ↑/↓ event of the round, Shift+←/→ round, F full screen, Esc deselects. */
export function useReplayKeys(stepRound: (dir: 1 | -1) => void) {
  const { state, roundFindings, viewer } = useReplayScreen();
  const selected = useReplayPlayer((s) => s.selected);
  const events = useMemo(
    () => (state ? roundEvents(state, listedMoments(roundFindings, state.kills, viewer.ownSteamIds, selected)) : []),
    [state, roundFindings, viewer.ownSteamIds, selected]
  );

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
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey) {
        if (target instanceof HTMLElement && (target.closest(OWN_ARROWS) || scrollsInside(target))) return;
        e.preventDefault();
        if (s.status !== "ready") return;
        const event = stepEvent(events, playhead(), e.key === "ArrowUp" ? -1 : 1, LEAD, useAim.getState().key);
        if (!event) return;
        if (event.finding) s.setActiveFinding(event.finding.id);
        goBefore(event);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepRound, events]);
}
