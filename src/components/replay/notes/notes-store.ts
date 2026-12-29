"use client";

/**
 * Notes of one match and the sketch being drawn. One store per player screen
 * (NotesProvider); playback itself stays in the replay-player store.
 */
import { createContext, useContext } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { canWriteNotes, notesAudience } from "@/lib/replay/note-access";
import { noteShapes, textLimit, type NewNote, type NoteColor, type NoteShape, type ReplayNote } from "@/lib/replay/notes";
import { clockAt, fmtClock } from "@/lib/replay/clock";
import type { LeaderNotes } from "@/lib/replay/live";
import { noteAlpha, type DrawTool } from "@/lib/replay/sketch";
import type { ReplayViewer } from "@/lib/replay/types";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { notesFocus, type NotesFocus } from "./focus";
import { orderNotes } from "./order";

export interface Sketch {
  id: string;
  /** The saved note it changes; null = a new one. */
  noteId: string | null;
  round: number;
  tick: number;
  clock: string;
  shapes: NoteShape[];
  text: string;
  /** Letters the sentence may have. */
  maxText: number;
  /** Earlier drawings, for undo. */
  past: NoteShape[][];
}

const hasText = (s: Sketch): boolean => s.text.trim() !== "";
export const sketchEmpty = (s: Sketch | null): boolean => !s || (s.shapes.length === 0 && !hasText(s));
/** Worth a place on the list: a new sketch, or a saved note changed, that nobody saved yet. */
const keeps = (s: Sketch, notes: ReplayNote[]): boolean => {
  if (sketchEmpty(s)) return false;
  const saved = notes.find((n) => n.id === s.noteId);
  return !saved || s.text !== saved.text || JSON.stringify(s.shapes) !== JSON.stringify(noteShapes(saved));
};
/** Everything nobody saved yet, the sketch under the pencil too. */
export const unsaved = ({ sketch, drafts, notes }: Pick<NotesState, "sketch" | "drafts" | "notes">): Sketch[] =>
  sketch && keeps(sketch, notes) ? [...drafts, sketch] : drafts;

/** New drawings not saved yet, the last one first. A changed note waits on the list: the map and the film have its saved version. */
export const newSketches = ({ sketch, drafts }: Pick<NotesState, "sketch" | "drafts">): Sketch[] =>
  (sketch ? [sketch, ...drafts] : drafts).filter((s) => !s.noteId && s.shapes.length > 0);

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
  /** The one being drawn, or drawn last. */
  sketch: Sketch | null;
  /** Older ones, waiting on the list. */
  drafts: Sketch[];
  /** The line under the finger right now, for the live session. */
  stroke: NoteShape | null;
  saving: boolean;
  /** What the leader of the live session has on the map, while watching along. */
  leader: LeaderNotes | null;
  /** The list is on the screen, so the map needn't repeat the sentence. */
  listOpen: boolean;

  reloadNotes: () => Promise<void>;
  /**
   * Draws here and now; the pencil never moves playback. A drawing without
   * words that is on the map at this moment comes along and goes on, any other
   * sketch waits on the list.
   */
  startDrawing: () => void;
  /** Goes back to a waiting sketch, at its moment. */
  openDraft: (id: string) => void;
  /** Changes the words and the drawing of the viewer's own saved note. */
  editNote: (note: ReplayNote) => void;
  /** Leaves the tools. The sketch, or a changed note, waits on the list until it is saved or dropped. */
  stopDrawing: () => void;
  setTool: (tool: DrawTool) => void;
  setColor: (color: NoteColor) => void;
  setText: (text: string) => void;
  addShape: (shape: NoteShape) => void;
  undo: () => void;
  clear: () => void;
  dropSketch: (id: string) => void;
  /** Playback moved while the tools were out. */
  followPlayback: () => void;
  save: () => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  share: (id: string) => Promise<boolean>;
  open: (note: ReplayNote) => void;
  markSeen: (ids: string[]) => void;
  setListOpen: (open: boolean) => void;
  /** Null = no longer watching along. */
  followLeader: (leader: LeaderNotes | null) => void;
}

export function createNotesStore(matchId: string, viewer: ReplayViewer): StoreApi<NotesState> {
  const base = `/api/matches/${matchId}/notes`;
  const audience = notesAudience(viewer);
  /** Latest answer wins; a write makes older reads stale. */
  let request = 0;
  let reading = 0;
  let sketches = 0;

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
      // What comes after "save" would be lost with the answer.
      if (sketch && !get().saving) set({ sketch: { ...sketch, ...change(sketch) } });
    };
    const written = (notes: ReplayNote[]) => {
      request++;
      set({ notes: orderNotes(notes), status: "ready" });
      // The read it made stale may have had news from the team.
      if (reading > 0) void get().reloadNotes();
    };
    const putAside = (): Sketch[] => unsaved(get());
    /** Takes the pencil to the sketch's own moment. */
    const drawAt = (sketch: Sketch, drafts: Sketch[]) => {
      const player = useReplayPlayer.getState();
      player.pause();
      set({ drawing: true, activeId: null, stroke: null, sketch, drafts });
      if (player.roundNumber !== sketch.round || Math.abs(playhead() - sketch.tick) > 1) {
        void player.loadRound(matchId, sketch.round, { at: sketch.tick, play: false });
      }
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
      drafts: [],
      stroke: null,
      saving: false,
      leader: null,
      listOpen: false,

      reloadNotes: async () => {
        const mine = ++request;
        reading++;
        const data = await send<{ notes: ReplayNote[] }>("", "GET");
        reading--;
        if (request !== mine) return;
        // A failed refresh keeps what is on the screen.
        if (data) set({ notes: orderNotes(data.notes), status: "ready" });
        else if (get().status !== "ready") set({ status: "error" });
      },

      startDrawing: () => {
        const player = useReplayPlayer.getState();
        const { drawing, canWrite, sketch, drafts, openDraft } = get();
        if (drawing || !canWrite || !player.round || player.status !== "ready") return;
        const round = player.round.number;
        const tick = Math.round(playhead());
        const now = { round, tick, clock: clockAt(player.round, tick) };
        if (sketch && sketch.noteId === null && sketch.round === round) {
          // Put away a moment ago, right here: go on with it.
          if (Math.abs(sketch.tick - tick) <= 1) return drawAt(sketch, get().drafts);
          if (!hasText(sketch) && noteAlpha(sketch.tick, tick) > 0) return drawAt({ ...sketch, ...now }, get().drafts);
        }
        // So does one that waits since before a reload.
        const here = drafts.find((d) => d.noteId === null && d.round === round && Math.abs(d.tick - tick) <= 1);
        if (here) return openDraft(here.id);
        const fresh: Sketch = { id: `s${Date.now().toString(36)}-${++sketches}`, noteId: null, ...now, shapes: [], text: "", maxText: textLimit(), past: [] };
        drawAt(fresh, putAside());
      },
      openDraft: (id) => {
        const { sketch, drawing } = get();
        if (sketch?.id === id) return drawing ? undefined : drawAt(sketch, get().drafts);
        const all = putAside();
        const draft = all.find((d) => d.id === id);
        if (draft) drawAt(draft, all.filter((d) => d !== draft));
      },
      editNote: (note) => {
        const { id, roundNumber: round, tick, text } = note;
        const { sketch, drafts, openDraft } = get();
        if (sketch?.id === id || drafts.some((d) => d.id === id)) return openDraft(id);
        drawAt({ id, noteId: id, round, tick, clock: fmtClock(note.clock), shapes: noteShapes(note), text, maxText: textLimit(text), past: [] }, putAside());
      },
      stopDrawing: () => {
        set({ drawing: false, stroke: null });
        const { sketch, notes } = get();
        if (sketchEmpty(sketch) || (sketch?.noteId && !keeps(sketch, notes))) set({ sketch: null });
      },
      setTool: (tool) => set({ tool }),
      setColor: (color) => set({ color }),
      setText: (text) => editSketch((s) => ({ text: text.replace(/\s*[\r\n]+\s*/g, " ").slice(0, s.maxText) })),
      addShape: (shape) => editSketch((s) => ({ shapes: [...s.shapes, shape], past: [...s.past, s.shapes] })),
      undo: () => editSketch((s) => (s.past.length ? { shapes: s.past[s.past.length - 1], past: s.past.slice(0, -1) } : {})),
      clear: () => editSketch((s) => (s.shapes.length ? { shapes: [], past: [...s.past, s.shapes] } : {})),
      dropSketch: (id) =>
        set((s) => (s.sketch?.id === id ? { sketch: null, stroke: null, drawing: false } : { drafts: s.drafts.filter((d) => d.id !== id) })),

      followPlayback: () => {
        const { drawing, sketch, stopDrawing } = get();
        if (!drawing || !sketch) return;
        const p = useReplayPlayer.getState();
        if (p.playing || p.roundNumber !== sketch.round) return stopDrawing();
        if (p.status !== "ready" || p.round?.number !== sketch.round || Math.abs(p.tick - sketch.tick) <= 1) return;
        // Nothing drawn yet: the note is about wherever playback stands now.
        const { round } = p;
        if (sketchEmpty(sketch) && !sketch.noteId) editSketch(() => ({ tick: Math.round(p.tick), clock: clockAt(round, p.tick) }));
        else stopDrawing();
      },

      save: async () => {
        const { sketch, saving } = get();
        if (!sketch || sketchEmpty(sketch) || saving) return false;
        // Without the list a changed note would look like a new one, and the new one like the only one.
        if (get().status !== "ready") {
          set({ saving: true });
          await get().reloadNotes();
          set({ saving: false });
          if (get().status !== "ready") return false;
        }
        // Nothing changed: the team needn't watch it again.
        if (!keeps(sketch, get().notes)) {
          get().stopDrawing();
          return true;
        }
        set({ saving: true });
        const body: NewNote = { round: sketch.round, tick: sketch.tick, text: sketch.text, drawing: { v: 1, shapes: sketch.shapes } };
        // Deleted meanwhile (the coach may): it becomes a new one.
        const noteId = get().notes.some((n) => n.id === sketch.noteId) ? sketch.noteId : null;
        const data = await send<{ note: ReplayNote }>(noteId ? `/${noteId}` : "", noteId ? "PATCH" : "POST", body);
        set({ saving: false });
        if (!data) return false;
        written([...get().notes.filter((n) => n.id !== noteId), data.note]);
        // Unless they have started another one meanwhile.
        if (get().sketch?.id === sketch.id) set({ sketch: null, stroke: null, drawing: false, activeId: data.note.id });
        else set((s) => ({ drafts: s.drafts.filter((d) => d.id !== sketch.id) }));
        return true;
      },
      remove: async (id) => {
        if (!(await send(`/${id}`, "DELETE"))) return false;
        written(get().notes.filter((n) => n.id !== id));
        const { activeId, sketch, dropSketch } = get();
        if (activeId === id) set({ activeId: null });
        dropSketch(sketch?.noteId === id ? sketch.id : id);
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
      followLeader: (leader) => {
        const { leader: was, activeId } = get();
        if (was === leader) return;
        if (was && leader && was.round === leader.round && was.note === leader.note && was.drawing === leader.drawing && was.shapes === leader.shapes) return;
        // The one they opened stays open when the viewer goes on alone.
        set({ leader, activeId: (!leader?.drawing && leader?.note) || activeId });
      },
    };
  });
}

/** The focus at the player's moment, or at `tick` for the canvas. */
export function focusNow(s: NotesState, tick?: number): NotesFocus {
  const p = useReplayPlayer.getState();
  return notesFocus(s, {
    round: p.status === "ready" ? (p.round?.number ?? null) : null,
    tick: tick ?? p.tick,
    playing: p.playing,
    onlyBy: useClipStore.getState().range ? s.viewerId : null,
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
