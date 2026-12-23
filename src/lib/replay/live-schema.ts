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
  /** The leader's unsaved drawing. Absent = unchanged, so a camera move doesn't resend it. */
  shapes: z.array(noteShapeSchema).max(40).optional(),
});
export type LiveState = z.infer<typeof liveStateSchema>;

/** POST …/live/state. `key`: the secret the leader got when starting. */
export const liveStatePostSchema = z.object({
  key: z.string().min(8).max(64),
  /** Server clock, see `at` above. */
  at: z.number().finite(),
  /** Grows with every message of the leader; an older one is dropped. */
  seq: z.number().int().min(1),
  state: liveStateSchema,
});
export type LiveStatePost = z.infer<typeof liveStatePostSchema>;

/** POST …/live/presence. Without `mode` it only measures the clock. */
export const livePresencePostSchema = z.object({
  conn: z.string().uuid().optional(),
  mode: z.enum(["lead", "follow", "solo", "leave"]).optional(),
});
export type LivePresencePost = z.infer<typeof livePresencePostSchema>;
