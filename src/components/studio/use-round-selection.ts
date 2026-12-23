"use client";

import { useCallback, useState } from "react";
import { selectInsight, selectRound, type Insight, type RoundSelection } from "@/lib/studio/rounds";
import { usePanel } from "./panel-state";

/**
 * The one selection the insight list, the round axis and the preview share.
 * Picking a round opens the preview panel if it is shut and, on a phone,
 * scrolls to it.
 */
export function useRoundSelection(insights: Insight[], initialRound: number, previewId: string) {
  const [selection, setSelection] = useState<RoundSelection>({ round: initialRound, insight: null });
  const preview = usePanel(previewId);

  const pickRound = (round: number, insight?: number) => {
    setSelection((s) => selectRound(insights, s, round, insight ?? s.insight));
    preview.show();
    // After the panel has opened, or its position is still the shut one's.
    requestAnimationFrame(() => {
      const el = document.getElementById(`panel-${previewId.replaceAll(".", "-")}`)?.parentElement;
      if (!el) return;
      const { top, bottom } = el.getBoundingClientRect();
      if (top > window.innerHeight - 240 || bottom < 160) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      };
    });
  };
  /** The preview's own arrows: no scrolling, the viewer is already looking at it. */
  const stepRound = useCallback((round: number) => setSelection((s) => selectRound(insights, s, round)), [insights]);
  const pickInsight = useCallback((nr: number | null) => setSelection((s) => selectInsight(insights, s, nr)), [insights]);

  return { ...selection, pickRound, stepRound, pickInsight };
}
