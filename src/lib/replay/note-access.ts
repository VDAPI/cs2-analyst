/**
 * Who reads, writes and removes notes on a match's replay. Pure, covered by
 * scripts/test-replay-notes.ts; the route handlers only load the facts.
 *
 * - Match of the viewer's team: every member writes, and every member sees
 *   the team's notes. There is no private note there any more, but notes from
 *   before (teamId null) stay visible to their author only, until the author
 *   shares them.
 * - Own match without a team: the uploader, for themselves.
 * - A rival's match, a pro demo, anyone else's: nothing to write.
 */
import type { TeamRoleName } from "@/lib/team/roster";
import { canManageContent } from "@/lib/team/roster";
import type { ReplayViewer } from "./types";

export type NotesAudience =
  | { kind: "team"; userId: string; teamId: string; role: TeamRoleName }
  | { kind: "own"; userId: string }
  | { kind: "none" };

export function notesAudience(viewer: Pick<ReplayViewer, "userId" | "team" | "isUploader"> | null): NotesAudience {
  if (viewer?.team) return { kind: "team", userId: viewer.userId, teamId: viewer.team.id, role: viewer.team.role };
  if (viewer?.isUploader) return { kind: "own", userId: viewer.userId };
  return { kind: "none" };
}

export const canWriteNotes = (a: NotesAudience): boolean => a.kind !== "none";

interface NoteOwner {
  userId: string;
  teamId: string | null;
}

/**
 * An uploader who left the team still sees what they wrote on their own demo
 * (`own`), not what teammates did.
 */
export function canSeeNote(note: NoteOwner, a: NotesAudience): boolean {
  if (a.kind === "none") return false;
  if (a.kind === "team" && note.teamId != null) return note.teamId === a.teamId;
  return note.userId === a.userId;
}

/** `role`: the viewer's role in the note's team right now, null when not a member (or a private note). */
export function canDeleteNote(note: NoteOwner, userId: string, role: TeamRoleName | null): boolean {
  if (note.userId === userId) return true;
  return note.teamId != null && role != null && canManageContent(role);
}

/** An old private note becomes a team moment: only its author decides. */
export function canShareNote(note: NoteOwner, a: NotesAudience): boolean {
  return a.kind === "team" && note.teamId == null && note.userId === a.userId;
}

/** The words and the drawing are the author's: a coach deletes a teammate's note but never puts words in their mouth. */
export function canEditNote(note: NoteOwner, a: NotesAudience): boolean {
  return a.kind !== "none" && note.userId === a.userId && canSeeNote(note, a);
}

/** The coach sees who hasn't watched a moment yet. */
export const seesUnseenBy = (a: NotesAudience): boolean => a.kind === "team" && canManageContent(a.role);

/**
 * Reading without a seat at the match: only a moment link lists notes, the ones
 * its author wrote in the seconds it plays, never a teammate's. A clip carries its own
 * drawings (`Share.clip`); the report link and /demo show none.
 */
export function publicNotesAllowed(r: { demo: boolean; shareKind: string | null }): boolean {
  return !r.demo && r.shareKind === "moment";
}
