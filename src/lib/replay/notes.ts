/**
 * Notes on a moment of the replay ("momenty"): one sentence and a drawing.
 * Coordinates are world units, so a note survives a new radar image.
 */
import { z } from "zod";

export const NOTE_COLORS = ["lime", "ct", "t", "red"] as const;
export const MAX_SHAPES = 40;
/** Points of one stroke after simplifying. */
export const MAX_POINTS = 200;
/** Points of a whole drawing: keeps a note, and a live state carrying it, well under the 64 KB body limit. */
export const MAX_DRAWING_POINTS = 1500;
/** One sentence. */
export const MAX_NOTE_TEXT = 280;
/** A saved drawing is on the map this long before and after its moment. */
export const NOTE_WINDOW_S = 3;

const coord = z.number().finite().min(-20_000).max(20_000);
const point = z.tuple([coord, coord]);
/** World height of the drawing's level (two-level maps); absent = upper. */
const level = coord.optional();
const color = z.enum(NOTE_COLORS);

export const noteShapeSchema = z.discriminatedUnion("type", [
  /** Two points = straight; more = the way the hand went (a run around a corner). */
  z.object({ type: z.literal("arrow"), color, points: z.array(point).min(2).max(MAX_POINTS), z: level }),
  z.object({ type: z.literal("pen"), color, points: z.array(point).min(2).max(MAX_POINTS), z: level }),
  z.object({ type: z.literal("pin"), color, at: point, z: level }),
]);
export const noteDrawingSchema = z.object({
  v: z.literal(1),
  shapes: z
    .array(noteShapeSchema)
    .max(MAX_SHAPES)
    .refine((shapes) => countPoints(shapes) <= MAX_DRAWING_POINTS, "Drawing too large"),
});

/** Body of POST /api/matches/[matchId]/notes: a sentence, a drawing or both. */
export const newNoteSchema = z
  .object({
    round: z.number().int().min(1).max(200),
    tick: z.number().int().min(0).max(100_000_000),
    // Postgres refuses NUL, and a note is one line.
    text: z
      .string()
      .max(2000)
      .default("")
      .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim())
      .pipe(z.string().max(MAX_NOTE_TEXT)),
    drawing: noteDrawingSchema,
  })
  .refine((n) => n.text !== "" || n.drawing.shapes.length > 0, "Empty note");
export type NewNote = z.input<typeof newNoteSchema>;

export const seenNotesSchema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(100) });

export type NoteColor = (typeof NOTE_COLORS)[number];
export type NoteShape = z.infer<typeof noteShapeSchema>;
export type NoteDrawing = z.infer<typeof noteDrawingSchema>;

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

/** Drawing of a stored note; null for old pins (they only have x, y) and unreadable JSON. */
export function parseDrawing(json: unknown): NoteDrawing | null {
  const parsed = noteDrawingSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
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
