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
  /** The leader's round is still loading: `tick` means nothing yet. */
  loading: z.boolean().optional(),
  /** The leader's unsaved drawing. Absent = unchanged, so a camera move doesn't resend it. */
  shapes: z.array(noteShapeSchema).max(40).optional(),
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
  /**
   * The full picture: sent on every (re)connection, when a session starts and
   * when another device of the leader takes over. `now`: server time.
   */
  | {
      type: "hello";
      /** This connection's id, sent back with presence. */
      conn: string;
      now: number;
      session: LiveSession | null;
      state: LiveState | null;
      at: number;
      seq: number;
      members: LiveMember[];
      leaderOnline: boolean;
      /** Accounts in the team, to show who is missing. */
      team: { userId: string; name: string }[];
    }
  /** `at`: server time (ms) the state was true, to catch up with playback. */
  | { type: "state"; state: LiveState; at: number; seq: number }
  /** Everybody in the session but the leader; `leaderOnline` false = they lost the connection. */
  | { type: "members"; members: LiveMember[]; leaderOnline: boolean }
  /** A note was saved or removed: reload the list. */
  | { type: "notes" }
  | { type: "end" }
  /** The server lost Redis; a new hello follows once it is back. */
  | { type: "down" }
  /** The viewer left the team (or the match is gone): don't reconnect. */
  | { type: "gone" };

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

/** Every POST answers with when it came in and went out, on the server clock. */
export interface LiveTiming {
  received: number;
  sent: number;
}

/** The leader confirms the state at least this often. */
export const LEADER_BEAT_MS = 5_000;
