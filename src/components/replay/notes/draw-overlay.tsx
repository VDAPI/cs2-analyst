"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils/cn";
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
  const note = useCurrentNote();
  const listOpen = useNotes((s) => s.listOpen);
  if (!note?.text || listOpen) return null;
  return (
    // Above the live session's strip when there is one.
    <p className="absolute bottom-2 left-1/2 [[data-live-strip]~div_&]:bottom-16 line-clamp-3 w-max max-w-[min(92%,560px)] -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] px-3 py-2 text-sm text-[var(--text-primary)] md:text-base">
      {note.text}
    </p>
  );
}
