/**
 * Notes on a moment of the replay ("momenty"): one sentence and a drawing.
 * Coordinates are world units, so a note survives a new radar image.
 */
import type { NewNote, NoteColor, NoteDrawing, NoteShape } from "./note-schema";

export type { NewNote, NoteColor, NoteDrawing, NoteShape };

export const NOTE_COLORS = ["lime", "ct", "t", "red"] as const;
export const MAX_SHAPES = 40;
/** Points of one stroke after simplifying. */
export const MAX_POINTS = 200;
/** Points of a whole drawing: keeps a note, and a live state carrying it, well under the 64 KB body limit. */
export const MAX_DRAWING_POINTS = 1500;
/** One sentence of a new note: three lines on a phone. */
export const MAX_NEW_TEXT = 140;
/** The longest a stored sentence may be; before 2026-12-24 a new one could be too. */
export const MAX_NOTE_TEXT = 280;
/** How long the sentence may be: a longer one from before keeps every letter while it is corrected. */
export const textLimit = (stored = ""): number => Math.max(MAX_NEW_TEXT, stored.length);
/** A saved drawing is on the map this long before and after its moment. */
export const NOTE_WINDOW_S = 3;

/** Points a shape holds. */
export function countPoints(shapes: readonly NoteShape[]): number {
  return shapes.reduce((n, s) => n + (s.type === "pin" ? 1 : s.points.length), 0);
}

/** Where a drawing points at: a pin, an arrow's tip, else the middle of the first stroke. Null when nothing is drawn. */
export function drawingAnchor(shapes: readonly NoteShape[]): { x: number; y: number } | null {
  const pin = shapes.find((s) => s.type === "pin");
  if (pin?.type === "pin") return { x: pin.at[0], y: pin.at[1] };
  const line = shapes.find((s) => s.type === "arrow") ?? shapes[0];
  if (!line || line.type === "pin") return null;
  const [x, y] = line.points[line.type === "arrow" ? line.points.length - 1 : line.points.length >> 1];
  return { x, y };
}

/** What a note shows on the map: its drawing, or the pin of an old note. */
export function noteShapes(note: { x: number; y: number; drawing: NoteDrawing | null }): NoteShape[] {
  return note.drawing ? note.drawing.shapes : [{ type: "pin", color: "lime", at: [note.x, note.y] }];
}

/** A note as GET /api/matches/[matchId]/notes returns it. */
export interface ReplayNote {
  id: string;
  roundNumber: number;
  tick: number;
  x: number;
  y: number;
  /** Empty when the drawing says it all. */
  text: string;
  /** Null for an old pin at x, y. */
  drawing: NoteDrawing | null;
  /** Seconds on the game clock at the note's moment. */
  clock: number;
  /** The whole team sees it; false = only the author. */
  shared: boolean;
  author: { id: string; name: string };
  createdAt: string;
  /** The viewer may delete it: author, coach or team owner. */
  canDelete: boolean;
  /** The viewer has seen it (always true for their own). */
  seen: boolean;
  /** Team members who haven't, only for owner and coach. */
  unseenBy?: string[];
}
