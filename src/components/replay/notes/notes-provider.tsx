"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NOTE_WINDOW_S, type NoteShape, type ReplayNote } from "@/lib/replay/notes";
import { TICK_RATE, type ReplayViewer } from "@/lib/replay/types";
import { useReplayPlayer } from "@/stores/replay-player";
import { createNotesStore, NotesContext, sketchEmpty, useNotes, useNotesApi } from "./notes-store";

export interface NotesProviderProps {
  matchId: string;
  viewer: ReplayViewer;
  children: ReactNode;
}

/** On the map this long = watched. */
const SEEN_AFTER_MS = 1000;
/** Coming back to the tab reads what teammates did, at most this often. */
const REFRESH_MS = 20_000;
const WINDOW = NOTE_WINDOW_S * TICK_RATE;
const NONE: NoteShape[] = [];

/** Loads the match's notes and holds the sketch being drawn. Wraps the whole player, inside the stage context. */
export function NotesProvider({ matchId, viewer, children }: NotesProviderProps) {
  const [store] = useState(() => createNotesStore(matchId, viewer));

  useEffect(() => {
    void store.getState().reloadNotes();
    let last = Date.now();
    const refresh = () => {
      if (document.hidden || Date.now() - last < REFRESH_MS) return;
      last = Date.now();
      void store.getState().reloadNotes();
    };
    document.addEventListener("visibilitychange", refresh);
    const unsubscribe = useReplayPlayer.subscribe(() => store.getState().followPlayback());
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      unsubscribe();
    };
  }, [store]);

  return (
    <NotesContext.Provider value={store}>
      <SeenTracker />
      {children}
    </NotesContext.Provider>
  );
}

const near = (n: { tick: number }, tick: number) => Math.abs(n.tick - tick) < WINDOW;

function SeenTracker() {
  const notes = useNotes((s) => s.notes);
  const api = useNotesApi();
  const unseen = useMemo(() => notes.filter((n) => !n.seen), [notes]);
  // A string, so the ten updates a second change nothing here.
  const showing = useReplayPlayer((s) =>
    unseen.length === 0 || s.status !== "ready"
      ? ""
      : unseen
          .filter((n) => n.roundNumber === s.round?.number && near(n, s.tick))
          .map((n) => n.id)
          .join(",")
  );
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => api.getState().markSeen(showing.split(",")), SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [showing, api]);
  return null;
}

/** The note on the map right now: the one opened last, else the closest. */
export function useCurrentNote(): ReplayNote | null {
  const notes = useNotes((s) => s.notes);
  const activeId = useNotes((s) => s.activeId);
  const id = useReplayPlayer((s) => {
    if (!s.round || s.status !== "ready") return null;
    let best: ReplayNote | null = null;
    for (const n of notes) {
      if (n.roundNumber !== s.round.number || !near(n, s.tick)) continue;
      if (n.id === activeId) return n.id;
      if (!best || Math.abs(n.tick - s.tick) < Math.abs(best.tick - s.tick)) best = n;
    }
    return best?.id ?? null;
  });
  return notes.find((n) => n.id === id) ?? null;
}

/** Number shown on the "Notatki" tab; unseen team moments when there are any. */
export function useNotesCount(): { total: number; unseen: number } {
  const total = useNotes((s) => s.notes.length);
  const unseen = useNotes((s) => s.notes.reduce((n, x) => n + (x.seen ? 0 : 1), 0));
  return { total, unseen };
}

export interface NoteMark {
  id: string;
  tick: number;
  /** The unsaved sketch. */
  draft: boolean;
}

/** This round's moments, for dots on the timeline. */
export function useNoteMarks(): NoteMark[] {
  const notes = useNotes((s) => s.notes);
  const sketch = useNotes((s) => s.sketch);
  const round = useReplayPlayer((s) => s.roundNumber);
  return useMemo(
    () => [
      ...notes.filter((n) => n.roundNumber === round).map((n) => ({ id: n.id, tick: n.tick, draft: false })),
      ...(sketch && sketch.round === round && !sketchEmpty(sketch) ? [{ id: "sketch", tick: sketch.tick, draft: true }] : []),
    ],
    [notes, sketch, round]
  );
}

/**
 * For the live session: what the leader is drawing right now, the line under the
 * finger included (empty once the tools are put away), and the list. `revision` changes when this viewer
 * saved, shared or deleted a note, so others should reload theirs.
 */
export function useSketch() {
  const done = useNotes((s) => (s.drawing && s.sketch ? s.sketch.shapes : NONE));
  const stroke = useNotes((s) => (s.drawing ? s.stroke : null));
  const shapes = useMemo(() => (stroke ? [...done, stroke] : done), [done, stroke]);
  const drawing = useNotes((s) => s.drawing);
  const revision = useNotes((s) => s.revision);
  const replaceNotes = useNotes((s) => s.replaceNotes);
  const reloadNotes = useNotes((s) => s.reloadNotes);
  return { shapes, drawing, revision, replaceNotes, reloadNotes };
}
