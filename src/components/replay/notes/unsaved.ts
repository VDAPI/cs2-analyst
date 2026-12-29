/**
 * What nobody saved yet outlives the page: leaving the replay, a reload or the
 * back button brings it back to the list. Kept in this browser only, per match
 * and account.
 */
import type { Sketch } from "./notes-store";

const VERSION = 1;
const keyOf = (matchId: string, userId: string) => `cs2a:replay-unsaved:${matchId}:${userId}`;

export function storeUnsaved(matchId: string, userId: string, sketches: readonly Sketch[]): void {
  try {
    if (sketches.length === 0) return localStorage.removeItem(keyOf(matchId, userId));
    // One step of undo is enough to tell a changed drawing from an untouched one.
    const slim = sketches.map((s) => ({ ...s, past: s.past.slice(-1) }));
    localStorage.setItem(keyOf(matchId, userId), JSON.stringify({ v: VERSION, sketches: slim }));
  } catch {
    // Private mode or a full store: it lives as long as the page.
  }
}

export function readUnsaved(matchId: string, userId: string): Sketch[] {
  try {
    const data = JSON.parse(localStorage.getItem(keyOf(matchId, userId)) ?? "null") as { v?: number; sketches?: unknown } | null;
    return data?.v === VERSION && Array.isArray(data.sketches) ? data.sketches.filter(isSketch) : [];
  } catch {
    return [];
  }
}

function isSketch(value: unknown): value is Sketch {
  const s = value as Partial<Sketch> | null;
  return (
    typeof s?.id === "string" &&
    (s.noteId === null || typeof s.noteId === "string") &&
    Number.isFinite(s.round) &&
    Number.isFinite(s.tick) &&
    typeof s.clock === "string" &&
    typeof s.text === "string" &&
    Number.isFinite(s.maxText) &&
    Array.isArray(s.shapes) &&
    Array.isArray(s.past)
  );
}
