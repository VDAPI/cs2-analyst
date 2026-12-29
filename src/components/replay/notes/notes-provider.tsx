"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ReplayNote } from "@/lib/replay/notes";
import type { ReplayViewer } from "@/lib/replay/types";
import { useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { createNotesStore, focusNow, NotesContext, unsaved, useNotes, useNotesApi } from "./notes-store";
import { readUnsaved, storeUnsaved } from "./unsaved";

export interface NotesProviderProps {
  matchId: string;
  viewer: ReplayViewer;
  children: ReactNode;
}

/** On the screen this long = watched. */
const SEEN_AFTER_MS = 1000;
/** Coming back to the tab reads what teammates did, at most this often. */
const REFRESH_MS = 20_000;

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

  // Not saved yet: waits in this browser too.
  const { userId } = viewer;
  useEffect(() => {
    if (!store.getState().canWrite) return;
    const left = readUnsaved(matchId, userId);
    if (left.length > 0) store.setState((s) => ({ drafts: [...left, ...s.drafts] }));
    return store.subscribe((s, was) => {
      if (s.sketch !== was.sketch || s.drafts !== was.drafts) storeUnsaved(matchId, userId, unsaved(s));
    });
  }, [store, matchId, userId]);

  return (
    <NotesContext.Provider value={store}>
      <SeenTracker />
      {children}
    </NotesContext.Provider>
  );
}

/** Watched = the note stood out on the screen for a moment: its sentence, or its drawing when it has none. */
function SeenTracker() {
  const api = useNotesApi();
  const note = useCurrentNote();
  const unseen = note && !note.seen ? note.id : null;
  useEffect(() => {
    if (!unseen) return;
    let timer: ReturnType<typeof setTimeout>;
    const start = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => api.getState().markSeen([unseen]), SEEN_AFTER_MS);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
    };
  }, [unseen, api]);
  return null;
}

/** The note that stands out right now: the leader's while watching along, else the one opened last, else the closest. */
export function useCurrentNote(): ReplayNote | null {
  const api = useNotesApi();
  const subscribe = useCallback(
    (cb: () => void) => {
      const stops = [api.subscribe(cb), useReplayPlayer.subscribe(cb), useClipStore.subscribe(cb)];
      return () => stops.forEach((stop) => stop());
    },
    [api]
  );
  const id = useSyncExternalStore(
    subscribe,
    () => focusNow(api.getState()).noteId,
    () => null
  );
  return useNotes((s) => s.notes.find((n) => n.id === id) ?? null);
}

/** Number shown on the "Notatki" tab; unseen team moments and what waits to be saved, when there are any. */
export function useNotesCount(): { total: number; unseen: number; waiting: number } {
  const total = useNotes((s) => s.notes.length);
  const unseen = useNotes((s) => s.notes.reduce((n, x) => n + (x.seen ? 0 : 1), 0));
  const waiting = useNotes((s) => (s.drawing ? 0 : unsaved(s).length));
  return { total, unseen, waiting };
}

export interface NoteMark {
  id: string;
  tick: number;
  /** Not saved yet: being drawn now, or waiting. */
  draft: boolean;
}

/** This round's moments, for dots on the timeline. */
export function useNoteMarks(): NoteMark[] {
  const notes = useNotes((s) => s.notes);
  const sketch = useNotes((s) => s.sketch);
  const drafts = useNotes((s) => s.drafts);
  const round = useReplayPlayer((s) => s.roundNumber);
  return useMemo(() => {
    const waiting = unsaved({ sketch, drafts, notes });
    return [
      // A changed note's outline stands in for its saved mark.
      ...notes.filter((n) => n.roundNumber === round && !waiting.some((w) => w.noteId === n.id)).map((n) => ({ id: n.id, tick: n.tick, draft: false })),
      ...waiting.filter((w) => w.round === round).map((w) => ({ id: w.id, tick: w.tick, draft: true })),
    ];
  }, [notes, sketch, drafts, round]);
}
