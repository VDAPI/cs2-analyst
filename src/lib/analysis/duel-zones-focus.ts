/**
 * Whose duels /heatmaps shows. Server side (names and sides come from
 * `viewer-side.ts`, the one rule of every map screen); the pick itself is pure
 * and covered by `npm run test:heatmaps`.
 */
import { defaultLineup, lineupName } from "@/lib/team/viewer-side";
import { DEFAULT_MATCHES, type Side } from "./duel-zones";

export interface LineupMatch {
  id: string;
  scoreCT: number;
  scoreT: number;
  players: Array<{ steamId: string; name: string; team: Side; kills: number }>;
}

/**
 * "ours": the viewer's team or the viewer played, `side` says on which
 * end-of-match side (null = not in that match). "lineups": none of the matches
 * has them, so the lineups go by their players' names and nothing is called
 * "ours".
 */
export interface Focus {
  mode: "ours" | "lineups";
  side: Record<string, Side | null>;
  /** Names of the followed lineup and, for a single match, of the other one ("lineups" only). */
  names: [string, string | null] | null;
}

/** How many of these matches "Last n" shows: those with a followed side, 0 when only `matchId` itself is there. */
export function lastMatches<P>(matches: ReadonlyArray<{ id: string; players: P }>, sideOf: (players: P, id: string) => Side | null, matchId: string): number {
  const usable = matches.filter((m) => sideOf(m.players, m.id) !== null);
  return usable.some((m) => m.id !== matchId) ? Math.min(usable.length, DEFAULT_MATCHES) : 0;
}

/**
 * `ourSide`: `loadViewerSide`'s answer. `mainLineup`: the most frequent lineup
 * of several matches (`detectTeams`), asked for only when nobody of ours played.
 */
export function resolveFocus<M extends LineupMatch>(
  matches: M[],
  ourSide: (m: M) => Side | null,
  mainLineup: (matches: M[]) => { side: (m: M) => Side | null; name: string } | null
): Focus {
  const ours = matches.map((m) => [m.id, ourSide(m)] as const);
  if (ours.some(([, s]) => s !== null)) return { mode: "ours", side: Object.fromEntries(ours), names: null };
  if (matches.length === 1) {
    const [m] = matches;
    const first = defaultLineup(m);
    const name = (side: Side) => lineupName(m.players.filter((p) => p.team === side));
    return { mode: "lineups", side: { [m.id]: first }, names: [name(first), name(first === "CT" ? "T" : "CT")] };
  }
  const main = mainLineup(matches);
  return {
    mode: "lineups",
    side: Object.fromEntries(matches.map((m) => [m.id, main?.side(m) ?? null])),
    names: main && [main.name, null],
  };
}
