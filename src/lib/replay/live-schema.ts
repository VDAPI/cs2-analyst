/** Validation of live sessions, apart from `live.ts` so that the browser doesn't download zod. */
import { z } from "zod";
import { noteShapeSchema } from "./note-schema";

export const liveStateSchema = z.object({
  round: z.number().int().min(1).max(200),
  tick: z.number().finite().min(0),
  playing: z.boolean(),
  speed: z.number().min(0.25).max(8),
  selected: z.string().max(32).nullable(),
  view: z.object({ cx: z.number().finite(), cy: z.number().finite(), zoom: z.number().min(1).max(12) }),
  /** The leader's round is still loading: `tick` means nothing yet. */
  loading: z.boolean().optional(),
  /** Seconds on the game clock at `tick`, for somebody looking at another round. */
  clock: z.number().min(0).max(200).optional(),
  /** The leader's unsaved drawing. Absent = unchanged, so a camera move doesn't resend it. */
  shapes: z.array(noteShapeSchema).max(40).optional(),
  /**
   * The note whose sentence is on the leader's screen; while they draw, the
   * saved one they correct. A private note goes as null. Absent = an older page.
   */
  note: z.string().max(40).nullable().optional(),
  /** A sketch is on the leader's map: the notes step back. */
  drawing: z.boolean().optional(),
});
export type LiveState = z.infer<typeof liveStateSchema>;

const coord = z.number().finite().min(-20_000).max(20_000);
/** What the leader points at, in world units. `z` picks the floor on two-level maps. `off`: they stopped pointing. */
export const liveCursorSchema = z.object({ x: coord, y: coord, z: coord.optional(), off: z.literal(true).optional() });
export type LiveCursor = z.infer<typeof liveCursorSchema>;

/** The secret the leader got when starting. */
const key = z.string().min(8).max(64);

const statePost = z.object({
  key,
  /** Server clock, see `at` above. */
  at: z.number().finite(),
  /** Grows with every message of the leader; an older one is dropped. */
  seq: z.number().int().min(1),
  state: liveStateSchema,
  cursor: liveCursorSchema.optional(),
});
export type LiveStatePost = z.infer<typeof statePost>;

/** Only the pointer moved: sent on, never stored. */
const cursorPost = z.strictObject({ key, cursor: liveCursorSchema });
export type LiveCursorPost = z.infer<typeof cursorPost>;

/** POST …/live/state. */
export const liveStatePostSchema = z.union([statePost, cursorPost]);

/** POST …/live. `take`: lead instead of whoever leads now. */
export const liveStartSchema = z.object({ take: z.boolean().optional() });

/** POST …/live/presence. Without `mode` it only measures the clock. */
export const livePresencePostSchema = z.object({
  conn: z.string().uuid().optional(),
  mode: z.enum(["lead", "follow", "solo", "leave"]).optional(),
});
export type LivePresencePost = z.infer<typeof livePresencePostSchema>;
