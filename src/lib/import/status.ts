import { failureReason, type FailureReason } from "@/lib/uploads/failure";

/**
 * What the "Add matches" screen shows for one match. Pure, covered by
 * `npm run test:platform`.
 */
export type ImportState =
  | { kind: "new" }
  | { kind: "failed"; reason: FailureReason }
  | { kind: "running" }
  | { kind: "done"; href: string }
  /** Analysed from a teammate's demo; the team breakdown is what they may open. */
  | { kind: "teammate"; href: string; by: string };

interface UploadState {
  status: string;
  deletedAt: Date | null;
  matchId: string | null;
  error: string | null;
}

export interface TeammateAnalysis {
  matchId: string;
  by: string;
}

export function importState(upload: UploadState | null, teammate?: TeammateAnalysis): ImportState {
  const own = upload && !upload.deletedAt ? upload : null;
  if (own?.status === "COMPLETED" && own.matchId) return { kind: "done", href: `/report/${own.matchId}` };
  if (own && own.status !== "FAILED" && own.status !== "COMPLETED") return { kind: "running" };
  if (teammate) return { kind: "teammate", href: `/matches/${teammate.matchId}/team`, by: teammate.by };
  return own ? { kind: "failed", reason: failureReason(own.error) } : { kind: "new" };
}

/** Can the player still send this match for analysis? */
export const isOpen = (s: ImportState) => s.kind === "new" || s.kind === "failed";

/** Players of the player's best represented team on their side: 3 to 5, else null (not a team match). */
export function lineupCount(sideSteamIds: string[], rosters: string[][]): number | null {
  const side = new Set(sideSteamIds);
  const best = Math.max(0, ...rosters.map((r) => new Set(r.filter((id) => side.has(id))).size));
  return best >= 3 ? best : null;
}

export type ImportTab = "faceit" | "premier" | "file";

/**
 * Which tab an address opens. Links that name matches or a folder
 * (`?faceit=`, `?steam=`, `?kind=`, `?folder=`) are about sending files.
 */
export function importTab(
  q: { tab?: string; select?: string; faceit?: string; steam?: string; kind?: string; folder?: string },
  faceitLinked: boolean
): ImportTab {
  if (q.tab === "faceit" || q.tab === "premier" || q.tab === "file") return q.tab;
  if (q.select) return "faceit";
  if (q.faceit || q.steam || q.kind || q.folder) return "file";
  return faceitLinked ? "faceit" : "file";
}
