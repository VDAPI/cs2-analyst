/** Validation of notes, apart from `notes.ts` so that the browser doesn't download zod. Browser code imports only types from here. */
import { z } from "zod";
import { MAX_DRAWING_POINTS, MAX_NEW_TEXT, MAX_POINTS, MAX_SHAPES, NOTE_COLORS, countPoints } from "./notes";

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

/** A sentence of up to `maxText` characters, a drawing or both. */
export const noteSchema = (maxText: number) =>
  z
    .object({
      round: z.number().int().min(1).max(200),
      tick: z.number().int().min(0).max(100_000_000),
      // Postgres refuses NUL, and a note is one line.
      text: z
        .string()
        .max(2000)
        .default("")
        .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim())
        .pipe(z.string().max(maxText)),
      drawing: noteDrawingSchema,
    })
    .refine((n) => n.text !== "" || n.drawing.shapes.length > 0, "Empty note");
/** Body of POST /api/matches/[matchId]/notes. */
export const newNoteSchema = noteSchema(MAX_NEW_TEXT);
export type NewNote = z.input<typeof newNoteSchema>;

export const seenNotesSchema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(100) });

export type NoteColor = (typeof NOTE_COLORS)[number];
export type NoteShape = z.infer<typeof noteShapeSchema>;
export type NoteDrawing = z.infer<typeof noteDrawingSchema>;

/** Drawing of a stored note; null for old pins (they only have x, y) and unreadable JSON. */
export function parseDrawing(json: unknown): NoteDrawing | null {
  const parsed = noteDrawingSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
