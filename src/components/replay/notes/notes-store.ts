"use client";

/**
 * Notes of one match and the sketch being drawn. One store per player screen
 * (NotesProvider); playback itself stays in the replay-player store.
 */
import { createContext, useContext } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { canWriteNotes, notesAudience } from "@/lib/replay/note-access";
import { MAX_NOTE_TEXT, type NewNote, type NoteColor, type NoteShape, type ReplayNote } from "@/lib/replay/notes";
import type { DrawTool } from "@/lib/replay/sketch";
import type { ReplayViewer } from "@/lib/replay/types";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { orderNotes } from "./order";

export interface Sketch {
  round: number;
  tick: number;
  shapes: NoteShape[];
  text: string;
  /** Earlier drawings, for undo. */
  past: NoteShape[][];
}

export const sketchEmpty = (s: Sketch | null): boolean => !s || (s.shapes.length === 0 && s.text.trim() === "");

export interface NotesState {
  viewerId: string;
  canWrite: boolean;
  /** Notes are the team's; otherwise only the viewer's. */
  forTeam: boolean;
  /** In list order. */
  notes: ReplayNote[];
  status: "loading" | "ready" | "error";
  /** The moment opened last, where "next" goes on from. */
  activeId: string | null;
  drawing: boolean;
  tool: DrawTool;
  color: NoteColor;
  sketch: Sketch | null;
  /** The line under the finger right now, for the live session. */
  stroke: NoteShape | null;
  saving: boolean;
  /** Grows with every note this viewer saves, shares or deletes. */
  revision: number;
  /** The list is on the screen, so the map needn't repeat the sentence. */
  listOpen: boolean;

  reloadNotes: () => Promise<void>;
  replaceNotes: (notes: ReplayNote[]) => void;
  /** Pauses here and draws; an unsaved sketch from another moment comes first. */
  startDrawing: () => void;
  /** Leaves the tools; whatever was drawn waits. */
  stopDrawing: () => void;
  setTool: (tool: DrawTool) => void;
  setColor: (color: NoteColor) => void;
  setText: (text: string) => void;
  addShape: (shape: NoteShape) => void;
  undo: () => void;
  clear: () => void;
  dropSketch: () => void;
  /** Playback moved while the tools were out. */
  followPlayback: () => void;
  save: () => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  share: (id: string) => Promise<boolean>;
  open: (note: ReplayNote) => void;
  markSeen: (ids: string[]) => void;
  setListOpen: (open: boolean) => void;
}

export function createNotesStore(matchId: string, viewer: ReplayViewer): StoreApi<NotesState> {
  const base = `/api/matches/${matchId}/notes`;
  const audience = notesAudience(viewer);
  /** Latest answer wins; a write makes older reads stale. */
  let request = 0;

  async function send<T>(path: string, method: string, body?: unknown): Promise<T | null> {
    try {
      const res = await fetch(base + path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      return res.ok ? ((await res.json()) as T) : null;
    } catch {
      return null;
    }
  }

  return createStore<NotesState>((set, get) => {
    const editSketch = (change: (s: Sketch) => Partial<Sketch>) => {
      const { sketch } = get();
      if (sketch) set({ sketch: { ...sketch, ...change(sketch) } });
    };
    const written = (notes: ReplayNote[]) => {
      request++;
      set((s) => ({ notes: orderNotes(notes), status: "ready", revision: s.revision + 1 }));
    };

    return {
      viewerId: viewer.userId,
      canWrite: canWriteNotes(audience),
      forTeam: audience.kind === "team",
      notes: [],
      status: "loading",
      activeId: null,
      drawing: false,
      tool: "arrow",
      color: "lime",
      sketch: null,
      stroke: null,
      saving: false,
      revision: 0,
      listOpen: false,

      reloadNotes: async () => {
        const mine = ++request;
        const data = await send<{ notes: ReplayNote[] }>("", "GET");
        if (request !== mine) return;
        // A failed refresh keeps what is on the screen.
        if (data) set({ notes: orderNotes(data.notes), status: "ready" });
        else if (get().status !== "ready") set({ status: "error" });
      },
      replaceNotes: (notes) => {
        request++;
        set({ notes: orderNotes(notes), status: "ready" });
      },

      startDrawing: () => {
        const player = useReplayPlayer.getState();
        const { sketch, canWrite } = get();
        if (!canWrite || !player.round || player.status !== "ready") return;
        player.pause();
        if (sketch && !sketchEmpty(sketch)) {
          set({ drawing: true, activeId: null });
          if (player.round.number !== sketch.round || Math.abs(playhead() - sketch.tick) > 1) {
            void player.loadRound(matchId, sketch.round, { at: sketch.tick, play: false });
          }
          return;
        }
        const tick = Math.round(playhead());
        set({ drawing: true, activeId: null, sketch: { round: player.round.number, tick, shapes: [], text: "", past: [] } });
      },
      stopDrawing: () => set((s) => ({ drawing: false, sketch: sketchEmpty(s.sketch) ? null : s.sketch })),
      setTool: (tool) => set({ tool }),
      setColor: (color) => set({ color }),
      setText: (text) => editSketch(() => ({ text: text.slice(0, MAX_NOTE_TEXT) })),
      addShape: (shape) => editSketch((s) => ({ shapes: [...s.shapes, shape], past: [...s.past, s.shapes] })),
      undo: () => editSketch((s) => (s.past.length ? { shapes: s.past[s.past.length - 1], past: s.past.slice(0, -1) } : {})),
      clear: () => editSketch((s) => (s.shapes.length ? { shapes: [], past: [...s.past, s.shapes] } : {})),
      dropSketch: () => set({ sketch: null, drawing: false }),

      followPlayback: () => {
        const { drawing, sketch, stopDrawing } = get();
        if (!drawing || !sketch) return;
        const p = useReplayPlayer.getState();
        if (p.playing || p.roundNumber !== sketch.round) return stopDrawing();
        if (p.status !== "ready" || p.round?.number !== sketch.round || Math.abs(p.tick - sketch.tick) <= 1) return;
        // Nothing drawn yet: the note is about wherever playback stands now.
        if (sketchEmpty(sketch)) editSketch(() => ({ tick: Math.round(p.tick) }));
        else stopDrawing();
      },

      save: async () => {
        const { sketch, saving } = get();
        if (!sketch || sketchEmpty(sketch) || saving) return false;
        set({ saving: true });
        const body: NewNote = { round: sketch.round, tick: sketch.tick, text: sketch.text, drawing: { v: 1, shapes: sketch.shapes } };
        const data = await send<{ note: ReplayNote }>("", "POST", body);
        set({ saving: false });
        if (!data) return false;
        written([...get().notes, data.note]);
        set({ sketch: null, drawing: false, activeId: data.note.id });
        return true;
      },
      remove: async (id) => {
        if (!(await send(`/${id}`, "DELETE"))) return false;
        written(get().notes.filter((n) => n.id !== id));
        if (get().activeId === id) set({ activeId: null });
        return true;
      },
      share: async (id) => {
        const data = await send<{ note: ReplayNote }>(`/${id}`, "PATCH");
        if (!data) return false;
        written(get().notes.map((n) => (n.id === id ? data.note : n)));
        return true;
      },

      open: (note) => {
        get().stopDrawing();
        set({ activeId: note.id });
        void useReplayPlayer.getState().loadRound(matchId, note.roundNumber, { at: note.tick, play: false });
      },
      markSeen: (ids) => {
        const fresh = get().notes.filter((n) => ids.includes(n.id) && !n.seen).map((n) => n.id);
        if (fresh.length === 0) return;
        set((s) => ({ notes: s.notes.map((n) => (fresh.includes(n.id) ? { ...n, seen: true } : n)) }));
        void send("/seen", "POST", { ids: fresh });
      },
      setListOpen: (listOpen) => set({ listOpen }),
    };
  });
}

export const NotesContext = createContext<StoreApi<NotesState> | null>(null);

export function useNotesApi(): StoreApi<NotesState> {
  const store = useContext(NotesContext);
  if (!store) throw new Error("Notes used outside <NotesProvider>");
  return store;
}

export function useNotes<T>(selector: (s: NotesState) => T): T {
  return useStore(useNotesApi(), selector);
}
