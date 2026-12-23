/**
 * Notes on a moment of the replay ("momenty"): one sentence and a drawing.
 * Coordinates are world units, so a note survives a new radar image.
 */
import { z } from "zod";

export const NOTE_COLORS = ["lime", "ct", "t", "red"] as const;
export const MAX_SHAPES = 40;
export const MAX_POINTS = 200;

const coord = z.number().finite().min(-20_000).max(20_000);
const point = z.tuple([coord, coord]);
/** World height of the drawing's level (two-level maps); absent = upper. */
const level = coord.optional();
const color = z.enum(NOTE_COLORS);

export const noteShapeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("arrow"), color, from: point, to: point, z: level }),
  z.object({ type: z.literal("pen"), color, points: z.array(point).min(2).max(MAX_POINTS), z: level }),
  z.object({ type: z.literal("pin"), color, at: point, z: level }),
]);
export const noteDrawingSchema = z.object({ v: z.literal(1), shapes: z.array(noteShapeSchema).max(MAX_SHAPES) });

export type NoteColor = (typeof NOTE_COLORS)[number];
export type NoteShape = z.infer<typeof noteShapeSchema>;
export type NoteDrawing = z.infer<typeof noteDrawingSchema>;

/** A note as GET /api/matches/[matchId]/notes returns it. */
export interface ReplayNote {
  id: string;
  roundNumber: number;
  tick: number;
  x: number;
  y: number;
  text: string;
  drawing: NoteDrawing | null;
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
