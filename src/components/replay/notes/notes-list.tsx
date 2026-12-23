"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ListVideo, Pencil } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { useLiveFollowing } from "../live/live";
import { useCurrentNote } from "./notes-provider";
import { sketchEmpty, useNotes, useNotesApi } from "./notes-store";
import { NoteRow, SketchRow } from "./note-row";
import { nextStep } from "./order";

/** The "Notatki" tab: every moment of the match, one per row. */
export function NotesList() {
  const t = useT();
  const store = useNotesApi();
  const notes = useNotes((s) => s.notes);
  const status = useNotes((s) => s.status);
  const canWrite = useNotes((s) => s.canWrite);
  const sketch = useNotes((s) => s.sketch);
  const current = useCurrentNote();
  const following = useLiveFollowing();
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    store.getState().setListOpen(true);
    return () => store.getState().setListOpen(false);
  }, [store]);

  const draft = sketch && !sketchEmpty(sketch) ? sketch : null;
  const draftAt = draft ? notes.findIndex((n) => n.roundNumber > draft.round || (n.roundNumber === draft.round && n.tick > draft.tick)) : -1;

  // The open moment (or the sketch) stays in view while stepping, playing or drawing.
  const currentId = current?.id;
  const inView = draft ? "sketch" : currentId;
  useEffect(() => {
    if (inView) list.current?.querySelector(`[data-note="${inView}"]`)?.scrollIntoView({ block: "nearest" });
  }, [inView]);

  if (status === "error") {
    return (
      <div className="flex flex-col items-start gap-2 p-3">
        <p className="text-sm text-[var(--text-tertiary)]">{t("replay2d.draw.loadFailed")}</p>
        <Button type="button" variant="secondary" size="sm" className="min-h-10" onClick={() => void store.getState().reloadNotes()}>
          {t("replay2d.draw.retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {notes.length === 0 && !draft ? (
        status === "ready" && (
          <p className="flex items-start gap-2 px-3 py-2 text-sm text-[var(--text-tertiary)]">
            {canWrite && <Pencil className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            {t(canWrite ? "replay2d.draw.empty" : "replay2d.draw.emptyReader")}
          </p>
        )
      ) : (
        <ol ref={list} className="min-h-0 flex-1 overflow-y-auto [&>li:first-child]:border-t-0">
          {notes.map((n, i) => (
            <Fragment key={n.id}>
              {draft && draftAt === i && <SketchRow sketch={draft} />}
              <NoteRow note={n} current={!draft && n.id === currentId} disabled={following} />
            </Fragment>
          ))}
          {draft && draftAt < 0 && <SketchRow sketch={draft} />}
        </ol>
      )}

      {notes.length > 1 && !following && <Stepper />}
    </div>
  );
}

/** One moment after another: how somebody who missed the session catches up. */
function Stepper() {
  const t = useT();
  const store = useNotesApi();
  const notes = useNotes((s) => s.notes);
  const activeId = useNotes((s) => s.activeId);
  const [started, setStarted] = useState(false);
  const at = notes.findIndex((n) => n.id === activeId);
  const go = (dir: 1 | -1) => {
    const note = nextStep(notes, activeId, dir);
    if (note) store.getState().open(note);
  };

  if (!started || at < 0) {
    const unseen = notes.filter((n) => !n.seen).length;
    return (
      <div className="shrink-0 border-t border-[var(--divider)] p-2">
        <Button
          type="button"
          variant={unseen > 0 ? "primary" : "secondary"}
          className="w-full"
          onClick={() => {
            setStarted(true);
            // From the top, unless a moment is open already.
            if (at < 0 || unseen > 0) store.setState({ activeId: null });
            go(1);
          }}
        >
          <ListVideo className="h-4 w-4" aria-hidden />
          {t("replay2d.draw.watch")}
          {unseen > 0 && <span className="font-mono">{unseen}</span>}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-[var(--divider)] p-2">
      <Button type="button" variant="secondary" className="w-11 px-0" disabled={at === 0} onClick={() => go(-1)} aria-label={t("replay2d.draw.previous")} title={t("replay2d.draw.previous")}>
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </Button>
      <span className="min-w-12 text-center font-mono text-sm text-[var(--text-secondary)]" aria-label={t("replay2d.draw.position", { n: at + 1, total: notes.length })}>
        {at + 1}/{notes.length}
      </span>
      <Button type="button" variant="primary" className="flex-1" disabled={at === notes.length - 1} onClick={() => go(1)}>
        {t("replay2d.draw.next")}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}
