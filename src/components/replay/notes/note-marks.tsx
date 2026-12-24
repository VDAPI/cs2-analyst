"use client";

import { useContext, useLayoutEffect, useMemo } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useClipOpen } from "../clip/clip-store";
import { freeX, MARK_GAP, ROW_Y, thin } from "../timeline/layout";
import { EventRowContext, TimeScaleContext } from "../timeline/scale-context";
import { useNoteMarks } from "./notes-provider";
import { useNotes, useNotesApi } from "./notes-store";

/** The number beside a pencil that stands for several notes. */
const DIGIT_PX = 7.5;

/**
 * Moments of the round as pencils on the timeline's row of mistakes (its
 * `children`); an outlined one is the unsaved sketch. The timeline does the
 * clicks and hints; keyboards have the notes list. While a clip is cut only
 * its author's stay, as on the map (use-notes-layer.ts).
 */
export function NoteMarks() {
  const t = useT();
  const scale = useContext(TimeScaleContext);
  const row = useContext(EventRowContext);
  const store = useNotesApi();
  const notes = useNotes((s) => s.notes);
  const viewerId = useNotes((s) => s.viewerId);
  const cutting = useClipOpen();
  const everyMark = useNoteMarks();
  const all = useMemo(
    () => (cutting ? everyMark.filter((m) => m.draft || notes.some((n) => n.id === m.id && n.author.id === viewerId)) : everyMark),
    [cutting, everyMark, notes, viewerId]
  );

  const marks = useMemo(() => {
    if (!scale || !row) return [];
    const taken = [...row.taken];
    return thin(all, (m) => scale.tickToX(m.tick), MARK_GAP).map((m) => {
      const tail = m.items.length > 1 ? String(m.items.length).length * DIGIT_PX + 1 : 0;
      const x = freeX(m.x, taken, scale.width, tail);
      taken.push(x, ...(tail ? [x + tail] : []));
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
    <span
      key={m.items[0].id}
      aria-hidden
      className="absolute flex h-3.5 -translate-y-1/2 items-center gap-px font-mono text-xs font-bold leading-none text-[var(--accent-2)] [filter:drop-shadow(0_0_1px_var(--surface-1))_drop-shadow(0_0_1px_var(--surface-1))]"
      style={{ left: m.x - 7, top: ROW_Y }}
    >
      <Pencil size={14} strokeWidth={2.25} className="shrink-0 fill-current data-[draft=true]:fill-none" data-draft={m.items[0].draft} />
      {m.items.length > 1 && m.items.length}
    </span>
  ));
}
