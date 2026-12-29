/**
 * Live sessions: the coach leads, everybody's replay stands on the same
 * moment. State lives in Redis only and reaches viewers over server-sent
 * events. Shapes shared by the route handlers and the client.
 */
import type { LiveCursor, LiveCursorPost, LivePresencePost, LiveState, LiveStatePost } from "./live-schema";
import type { NoteShape } from "./note-schema";

export type { LiveCursor, LiveCursorPost, LivePresencePost, LiveState, LiveStatePost };

export interface LiveMember {
  userId: string;
  name: string;
  /** Watching along, or looking around on their own. */
  following: boolean;
}

/** What of the notes the leader has on the map, for the team's maps. */
export interface LeaderNotes {
  round: number;
  /** See `LiveState.note`; undefined = the leader's page doesn't say. */
  note: string | null | undefined;
  drawing: boolean;
  shapes: NoteShape[];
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
   * when somebody else, or another device of the leader, takes over. `now`:
   * server time.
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
  | { type: "state"; state: LiveState; at: number; seq: number; cursor?: LiveCursor }
  /** The leader's pointer on the map; it fades when it leaves the map or rests for long. */
  | { type: "cursor"; cursor: LiveCursor }
  /** Everybody in the session but the leader; `leaderOnline` false = they lost the connection. */
  | { type: "members"; members: LiveMember[]; leaderOnline: boolean }
  /** A note was saved or removed: reload the list. */
  | { type: "notes" }
  | { type: "end" }
  /** The server lost Redis; a new hello follows once it is back. */
  | { type: "down" }
  /** The viewer left the team (or the match is gone): don't reconnect. */
  | { type: "gone" };

/** Every POST answers with when it came in and went out, on the server clock. */
export interface LiveTiming {
  received: number;
  sent: number;
}

/** The leader confirms the state at least this often. */
export const LEADER_BEAT_MS = 5_000;
