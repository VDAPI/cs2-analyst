/**
 * Live sessions: the coach leads, everybody's replay stands on the same
 * moment. State lives in Redis only and reaches viewers over server-sent
 * events. Shapes shared by the route handlers and the client.
 */
import { z } from "zod";
import { noteShapeSchema } from "./notes";

export const liveStateSchema = z.object({
  round: z.number().int().min(1).max(200),
  tick: z.number().finite().min(0),
  playing: z.boolean(),
  speed: z.number().min(0.25).max(8),
  selected: z.string().max(32).nullable(),
  view: z.object({ cx: z.number().finite(), cy: z.number().finite(), zoom: z.number().min(1).max(12) }),
  /** The leader's unsaved drawing. */
  shapes: z.array(noteShapeSchema).max(40),
});
export type LiveState = z.infer<typeof liveStateSchema>;

export interface LiveMember {
  userId: string;
  name: string;
  /** Watching along, or looking around on their own. */
  following: boolean;
}

export interface LiveSession {
  matchId: string;
  teamId: string;
  leader: { userId: string; name: string };
  startedAt: number;
}

export type LiveEvent =
  | { type: "hello"; session: LiveSession | null; state: LiveState | null; at: number; members: LiveMember[] }
  /** `at`: server time (ms) the state was true, to catch up with playback. */
  | { type: "state"; state: LiveState; at: number; seq: number }
  | { type: "members"; members: LiveMember[] }
  /** A note was saved or removed: reload the list. */
  | { type: "notes" }
  | { type: "end" };
