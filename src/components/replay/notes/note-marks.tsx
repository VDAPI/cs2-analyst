"use client";

import { useContext } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { TimeScaleContext } from "../timeline/scale-context";
import { useNoteMarks } from "./notes-provider";
import { useNotes, useNotesApi } from "./notes-store";

/** Moments of the round as dots on the timeline (its `children`); a ring is the unsaved sketch. */
export function NoteMarks() {
  const t = useT();
  const scale = useContext(TimeScaleContext);
  const store = useNotesApi();
  const notes = useNotes((s) => s.notes);
  const marks = useNoteMarks();
  if (!scale) return null;

  const open = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (note) store.getState().open(note);
    else store.getState().startDrawing();
  };
  return marks.map((m) => (
    <button
      key={m.id}
      type="button"
      // The list does the same for keyboards; on touch the dot would take the scrub.
      tabIndex={-1}
      aria-hidden
      title={m.draft ? t("replay2d.draw.sketch") : notes.find((n) => n.id === m.id)?.text || t("replay2d.draw.drawing")}
      onClick={() => open(m.id)}
      style={{ left: scale.tickToX(m.tick) }}
      className="absolute -top-2 flex h-4 w-4 -translate-x-1/2 items-center justify-center [@media(pointer:fine)]:pointer-events-auto"
    >
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-full shadow-[0_0_0_2px_var(--surface-1)]",
          m.draft ? "border-2 border-[var(--accent-2)] bg-[var(--surface-1)]" : "bg-[var(--accent-2)]"
        )}
      />
    </button>
  ));
}
