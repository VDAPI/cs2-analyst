/**
 * Which matches of "Akcje" the viewer folded or unfolded, kept in this browser
 * (localStorage), newest choice last. Not in the panels' cookie: its 80 places
 * are for all screens together and dozens of matches would push the others
 * out. Only what the viewer chose is kept; the rest opens by default.
 * Pure, `npm run test:social`.
 */
export const FOLDS_KEY = "cs2a-clips-open";
/** As many as the screen lists twice over; the oldest choices go first. */
export const MAX_FOLDS = 60;

/** Match id → open. */
export type Folds = ReadonlyMap<string, boolean>;

export function parseFolds(raw: string | null): Folds {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return new Map();
    return new Map(list.filter((e): e is [string, boolean] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "boolean").slice(-MAX_FOLDS));
  } catch {
    return new Map();
  }
}

/** The stored text after one more choice. */
export function withFold(folds: Folds, matchId: string, open: boolean): string {
  const next = new Map(folds);
  next.delete(matchId);
  next.set(matchId, open);
  return JSON.stringify([...next].slice(-MAX_FOLDS));
}
