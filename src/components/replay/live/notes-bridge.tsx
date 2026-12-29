"use client";

import { useEffect } from "react";
import { MAX_SHAPES, type NoteShape } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { focusNow, useNotesApi, type NotesState } from "../notes/notes-store";
import type { LiveController } from "./controller";
import type { OwnNotes } from "./leader";

const NONE: NoteShape[] = [];
const NOTHING: OwnNotes = { note: null, drawing: false, shapes: NONE };
/** The new version of a note comes this late at most. */
const LOAD_MS = 2_000;

/** What of our notes the team may see. A private note stays here: no id, no drawing, also while it is corrected. */
function ownNotes(s: NotesState): OwnNotes {
  const { noteId, sketching, hidden } = focusNow(s);
  const id = sketching ? hidden : noteId;
  if (id && !s.notes.find((n) => n.id === id)?.shared) return NOTHING;
  if (!sketching) return id ? { ...NOTHING, note: id } : NOTHING;
  const shapes = s.sketch?.shapes ?? NONE;
  return { note: id, drawing: true, shapes: s.drawing && s.stroke && shapes.length < MAX_SHAPES ? [...shapes, s.stroke] : shapes };
}

/** The leader's sketch and open note go out to the team; theirs, and a note anybody saves, come in. */
export function NotesBridge({ controller }: { controller: LiveController }) {
  const notes = useNotesApi();
  useEffect(() => {
    let loading = 0;
    const give = () => controller.setNotes(ownNotes(notes.getState()));
    const take = () => {
      const next = controller.leaderNotes();
      const { leader, followLeader } = notes.getState();
      // They saved: the sketch stays until the saved note is here, so neither a gap nor the old version shows.
      if (loading > 0 && leader?.drawing && next && !next.drawing) return;
      followLeader(next);
    };
    const reload = async () => {
      loading++;
      await Promise.race([notes.getState().reloadNotes(), new Promise((r) => setTimeout(r, LOAD_MS))]);
      loading--;
      take();
    };
    give();
    take();
    const stops = [
      notes.subscribe(give),
      useReplayPlayer.subscribe(give),
      useClipStore.subscribe(give),
      controller.subscribe(take),
      controller.onLeader(take),
      controller.onNotes(() => void reload()),
    ];
    return () => {
      stops.forEach((stop) => stop());
      notes.getState().followLeader(null);
    };
  }, [notes, controller]);
  return null;
}
