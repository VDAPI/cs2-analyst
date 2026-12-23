"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { useStage } from "../stage/stage-context";
import { DrawTools } from "./draw-tools";
import { useNotes } from "./notes-store";
import { useCurrentNote } from "./notes-provider";
import { useNotesLayer } from "./use-notes-layer";

/** Over the map: the notes themselves, the tools while drawing, and the sentence when the list is out of sight. */
export function DrawOverlay() {
  const frame = useRef<HTMLDivElement>(null);
  const drawing = useNotes((s) => s.drawing);
  useNotesLayer();
  return (
    <div ref={frame} className={cn("pointer-events-none absolute inset-0", drawing && "shadow-[inset_0_0_0_2px_var(--border-active)]")}>
      {drawing ? <DrawTools frame={frame} /> : <Caption />}
    </div>
  );
}

function Caption() {
  const stage = useStage();
  const note = useCurrentNote();
  const listOpen = useNotes((s) => s.listOpen);
  const round = useReplayPlayer((s) => s.roundNumber);
  // The map gives the sentence a strip of its own, for the whole round: it
  // neither covers a player nor makes the map jump when it comes up.
  const longest = useNotes((s) => (s.listOpen ? 0 : Math.max(0, ...s.notes.filter((n) => n.roundNumber === round).map((n) => n.text.length))));
  useEffect(() => {
    if (longest === 0) return;
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    stage.reserveBottom(wide ? (longest > 60 ? 84 : 60) : longest > 44 ? 58 : 38);
    return () => stage.reserveBottom(0);
  }, [stage, longest]);
  if (!note?.text || listOpen) return null;
  return (
    // Above the live session's strip when there is one.
    <p className="absolute bottom-2 left-1/2 line-clamp-2 w-max max-w-[min(94%,560px)] -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1 text-[13px] leading-5 text-[var(--text-primary)] lg:px-3 lg:py-2 lg:text-base [[data-live-strip]~div_&]:bottom-16">
      {note.text}
    </p>
  );
}
