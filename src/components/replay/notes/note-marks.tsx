"use client";

import { useContext, useLayoutEffect, useMemo } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useClipOpen } from "../clip/clip-store";
import { MARK_GAP, ROW_Y, thin, type NoteSpot } from "../timeline/layout";
import { EventRowContext, TimeScaleContext } from "../timeline/scale-context";
import { useNoteMarks } from "./notes-provider";
import { useNotes, useNotesApi } from "./notes-store";
import { usePencil } from "./use-pencil";

/** The number beside a pencil that stands for several notes. */
const DIGIT_PX = 7.5;
const NONE: readonly NoteSpot[] = [];

/**
 * Moments of the round as pencils on the timeline's row of mistakes (its
 * `children`); an outlined one is not saved yet. The timeline does the
 * clicks and hints; keyboards have the notes list. While a clip is cut only
 * its author's stay, as on the map (use-notes-layer.ts).
 */
export function NoteMarks() {
  const t = useT();
  const scale = useContext(TimeScaleContext);
  const row = useContext(EventRowContext);
  const store = useNotesApi();
  const pencil = usePencil();
  const notes = useNotes((s) => s.notes);
  const viewerId = useNotes((s) => s.viewerId);
  const cutting = useClipOpen();
  const everyMark = useNoteMarks();
  const all = useMemo(
    () => (cutting ? everyMark.filter((m) => m.draft || notes.some((n) => n.id === m.id && n.author.id === viewerId)) : everyMark),
    [cutting, everyMark, notes, viewerId]
  );

  // The timeline places them: a mistake of the same moment moves a little too.
  const wanted = useMemo(
    () =>
      scale
        ? thin(all, (m) => scale.tickToX(m.tick), MARK_GAP).map((m) => ({
            ...m,
            tail: m.items.length > 1 ? String(m.items.length).length * DIGIT_PX + 1 : 0,
          }))
        : [],
    [all, scale]
  );
  const setNotes = row?.setNotes;
  useLayoutEffect(() => {
    setNotes?.(wanted.length > 0 ? wanted : NONE);
    return () => setNotes?.(NONE);
  }, [setNotes, wanted]);
  const places = row?.notes;
  const marks = useMemo(
    () => (places && places.length === wanted.length ? wanted.map((m, i) => ({ ...m, ...places[i] })) : []),
    [wanted, places]
  );

  useLayoutEffect(() => {
    if (!row) return;
    const text = ({ id, draft }: { id: string; draft: boolean }) =>
      draft ? t("replay2d.draw.sketch") : notes.find((n) => n.id === id)?.text || t("replay2d.draw.drawing");
    row.extras.current = marks.map(({ x, flip, tail, items }) => ({
      // The middle of pencil and number: between two marks the pointer gets the nearer one.
      x: x + (flip ? -tail : tail) / 2,
      label: text(items[0]) + (items.length > 1 ? ` +${items.length - 1}` : ""),
      // Several notes on one mark: every click opens the next one.
      open: () => {
        const { activeId, open, openDraft } = store.getState();
        const next = items[(items.findIndex((m) => m.id === activeId) + 1) % items.length];
        const note = notes.find((n) => n.id === next.id);
        if (note && !next.draft) open(note);
        else pencil(() => openDraft(next.id));
      },
    }));
    return () => {
      row.extras.current = [];
    };
  }, [row, marks, notes, store, pencil, t]);

  return marks.map((m) => (
    <span
      key={m.items[0].id}
      aria-hidden
      className="absolute flex h-3.5 -translate-y-1/2 items-center gap-px font-mono text-xs font-bold leading-none text-[var(--accent-2)] [filter:drop-shadow(0_0_1px_var(--surface-1))_drop-shadow(0_0_1px_var(--surface-1))]"
      style={{ left: m.x - 7 - (m.flip ? m.tail : 0), top: ROW_Y }}
    >
      {m.flip && m.items.length}
      <Pencil size={14} strokeWidth={2.25} className="shrink-0 fill-current data-[draft=true]:fill-none" data-draft={m.items.some((i) => i.draft)} />
      {m.tail > 0 && !m.flip && m.items.length}
    </span>
  ));
}
