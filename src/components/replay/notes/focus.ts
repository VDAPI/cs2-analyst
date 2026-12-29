/**
 * Which note stands out on the map right now, for the map, the sentence, the
 * list and the live session alike. Pure.
 */
import { NOTE_WINDOW } from "@/lib/replay/sketch";
import type { LeaderNotes } from "@/lib/replay/live";

export interface NotesFocus {
  /** Its sentence is on the screen, its drawing at full strength. */
  noteId: string | null;
  /** A sketch is on the map. */
  sketching: boolean;
  /** The saved version of the note being corrected: not drawn. */
  hidden: string | null;
}

interface Marked {
  id: string;
  roundNumber: number;
  tick: number;
  author: { id: string };
}

export interface FocusInput {
  notes: readonly Marked[];
  /** Opened last. */
  activeId: string | null;
  sketch: { noteId: string | null; round: number; tick: number; shapes: readonly unknown[] } | null;
  drawing: boolean;
  /** Set while watching somebody lead: their screen decides. */
  leader: LeaderNotes | null;
}

export interface Moment {
  /** Null while it loads. */
  round: number | null;
  tick: number;
  playing: boolean;
  /** Only this author's notes are on the map (a clip is being cut). */
  onlyBy?: string | null;
}

const NOTHING: NotesFocus = { noteId: null, sketching: false, hidden: null };

export function notesFocus({ notes, activeId, sketch, drawing, leader }: FocusInput, { round, tick, playing, onlyBy }: Moment): NotesFocus {
  if (leader?.drawing) return { noteId: null, sketching: true, hidden: leader.note ?? null };
  if (round === null) return NOTHING;
  const near = (at: number) => Math.abs(at - tick) < NOTE_WINDOW;
  const shown = (n: Marked) => n.roundNumber === round && near(n.tick) && (!onlyBy || n.author.id === onlyBy);
  if (leader && leader.note !== undefined) {
    const note = notes.find((n) => n.id === leader.note);
    return note && shown(note) ? { ...NOTHING, noteId: note.id } : NOTHING;
  }
  if (drawing) return { noteId: null, sketching: true, hidden: sketch?.noteId ?? null };

  let best: Marked | null = null;
  for (const n of notes) {
    if (!shown(n)) continue;
    if (n.id === activeId) return { ...NOTHING, noteId: n.id };
    if (!best || Math.abs(n.tick - tick) < Math.abs(best.tick - tick)) best = n;
  }
  // A corrected note waits on the list: the map has its saved version.
  if (!playing && sketch && !sketch.noteId && sketch.shapes.length > 0 && sketch.round === round && near(sketch.tick)) return { ...NOTHING, sketching: true };
  return best ? { ...NOTHING, noteId: best.id } : NOTHING;
}
