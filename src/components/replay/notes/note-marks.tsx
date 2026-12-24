"use client";

import { useContext, useLayoutEffect, useMemo } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { freeX, MARK_GAP, ROW_Y, thin } from "../timeline/layout";
import { EventRowContext, TimeScaleContext } from "../timeline/scale-context";
import { useNoteMarks } from "./notes-provider";
import { useNotes, useNotesApi } from "./notes-store";

/**
 * Moments of the round as pencils on the timeline's row of mistakes (its
 * `children`); an outlined one is the unsaved sketch. The timeline does the
 * clicks and hints; keyboards have the notes list.
 */
export function NoteMarks() {
  const t = useT();
  const scale = useContext(TimeScaleContext);
  const row = useContext(EventRowContext);
  const store = useNotesApi();
  const notes = useNotes((s) => s.notes);
  const all = useNoteMarks();

  const marks = useMemo(() => {
    if (!scale || !row) return [];
    const taken = [...row.taken];
    return thin(all, (m) => scale.tickToX(m.tick), MARK_GAP).map((m) => {
      const x = freeX(m.x, taken, scale.width);
      taken.push(x);
      return { ...m, x };
    });
  }, [all, scale, row]);

  useLayoutEffect(() => {
    if (!row) return;
    const text = (id: string) =>
      id === "sketch" ? t("replay2d.draw.sketch") : notes.find((n) => n.id === id)?.text || t("replay2d.draw.drawing");
    row.extras.current = marks.map(({ x, items }) => ({
      x,
      label: text(items[0].id) + (items.length > 1 ? ` +${items.length - 1}` : ""),
      // Several notes on one mark: every click opens the next one.
      open: () => {
        const { activeId, open, startDrawing } = store.getState();
        const next = items[(items.findIndex((m) => m.id === activeId) + 1) % items.length];
        const note = notes.find((n) => n.id === next.id);
        if (note) open(note);
        else startDrawing();
      },
    }));
    return () => {
      row.extras.current = [];
    };
  }, [row, marks, notes, store, t]);

  return marks.map((m) => (
    <Pencil
      key={m.items[0].id}
      aria-hidden
      size={14}
      strokeWidth={2.25}
      className="absolute -translate-x-1/2 -translate-y-1/2 fill-[var(--accent-2)] text-[var(--accent-2)] [filter:drop-shadow(0_0_1px_var(--surface-1))_drop-shadow(0_0_1px_var(--surface-1))] data-[draft=true]:fill-none"
      data-draft={m.items[0].draft}
      style={{ left: m.x, top: ROW_Y }}
    />
  ));
}
