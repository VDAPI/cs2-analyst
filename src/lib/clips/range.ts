/**
 * The stretch of a round the replay's "Klip" cuts out: the last seconds
 * before now, then whatever its two handles say. Pure, covered by
 * `npm run test:social`.
 */
import { NOTE_WINDOW_S, noteShapes, type NoteShape, type ReplayNote } from "@/lib/replay/notes";
import { TICK_RATE, type RoundData, type Side } from "@/lib/replay/types";
import { drawingsFit, MAX_CLIP_SECONDS, type ClipDrawing, type ClipSegment, type ClipShare } from "./clip";

/** Whole ticks. */
export type ClipRange = ClipSegment;
export type ClipEdge = "from" | "to";

export const CLIP_SECONDS = 10;
export const MIN_CLIP_SECONDS = 1;
/** Pressed right after the start of the round: at least this much. */
const FIRST_SECONDS = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The last CLIP_SECONDS up to `at`, inside the round. */
export function lastSeconds(at: number, round: ClipRange): ClipRange {
  const now = clamp(Math.round(at), round.from, round.to);
  const from = Math.max(round.from, now - CLIP_SECONDS * TICK_RATE);
  return { from, to: Math.min(round.to, Math.max(now, from + FIRST_SECONDS * TICK_RATE)) };
}

/** One edge dragged to `tick`; the other one stays, so it stops at the shortest and the longest clip. */
export function moveEdge(range: ClipRange, edge: ClipEdge, tick: number, round: ClipRange): ClipRange {
  const { min, max } = edgeLimits(range, edge, round);
  return { ...range, [edge]: clamp(Math.round(tick), min, max) };
}

export function edgeLimits(range: ClipRange, edge: ClipEdge, round: ClipRange): { min: number; max: number } {
  const shortest = MIN_CLIP_SECONDS * TICK_RATE;
  const longest = MAX_CLIP_SECONDS * TICK_RATE;
  return edge === "from"
    ? { min: Math.max(round.from, range.to - longest), max: Math.max(round.from, range.to - shortest) }
    : { min: Math.min(round.to, range.from + shortest), max: Math.min(round.to, range.from + longest) };
}

/** Ticks of this player's kills of enemies in the range. */
export function killsIn(round: Pick<RoundData, "frames" | "kills">, range: ClipRange, steamId: string): number[] {
  const side = new Map(round.frames[0]?.players.map((p) => [p.steamId, p.team]));
  return round.kills
    .filter((k) => k.attackerSteamId === steamId && k.tick >= range.from && k.tick <= range.to)
    .filter((k) => k.victimSteamId !== steamId && (!side.has(steamId) || side.get(k.victimSteamId) !== side.get(steamId)))
    .map((k) => k.tick);
}

export interface FilmMark {
  tick: number;
  /** The killer's side in this round. */
  side: Side;
}

/**
 * Kills on a film's timeline. A clip with players keeps their stored marks; on
 * the whole map it is everybody's kills of enemies, read from the round, so
 * links that stored none have them too.
 */
export function filmMarks(round: Pick<RoundData, "frames" | "kills">, clip: Pick<ClipShare, "segments" | "marks" | "defuse" | "players">, steamId: string | null): FilmMark[] {
  const side = new Map(round.frames[0]?.players.map((p) => [p.steamId, p.team]));
  if (steamId || clip.players?.length) {
    const own = side.get(steamId ?? clip.players?.[0] ?? "") ?? "CT";
    return clip.marks.filter((tick) => tick !== clip.defuse).map((tick) => ({ tick, side: own }));
  }
  return [...side].flatMap(([id, team]) => clip.segments.flatMap((s) => killsIn(round, s, id).map((tick) => ({ tick, side: team }))));
}

/** Who has the most kills in the range (the first of them on a tie), null when nobody. */
export function topFragger(round: Pick<RoundData, "frames" | "kills">, range: ClipRange): string | null {
  let best: string | null = null;
  let most = 0;
  for (const id of new Set(round.kills.map((k) => k.attackerSteamId))) {
    const n = id ? killsIn(round, range, id).length : 0;
    if (n > most) [best, most] = [id, n];
  }
  return best;
}

/** The drawings the film shows, as many as a clip may carry; earlier in the list = more important. */
export function drawingsIn(all: readonly ClipDrawing[], range: ClipRange): ClipDrawing[] {
  const window = NOTE_WINDOW_S * TICK_RATE;
  const out: ClipDrawing[] = [];
  for (const d of all) {
    if (d.shapes.length === 0 || d.tick <= range.from - window || d.tick >= range.to + window) continue;
    if (drawingsFit([...out, d])) out.push(d);
  }
  return out;
}

/**
 * What this person drew around the range: the unsaved sketches, then their own
 * saved notes. Teammates' notes stay on the team's map: a clip leaves the team.
 */
export function ownClipDrawings(
  round: number,
  range: ClipRange,
  from: { viewerId: string; sketches: readonly { round: number; tick: number; shapes: NoteShape[] }[]; notes: readonly ReplayNote[] }
): ClipDrawing[] {
  const { sketches, notes, viewerId } = from;
  const saved = notes
    .filter((n) => n.roundNumber === round && n.author.id === viewerId)
    .map((n) => ({ tick: n.tick, shapes: noteShapes(n), ...(n.text && { text: n.text }) }));
  const now = sketches.filter((s) => s.round === round).map(({ tick, shapes }) => ({ tick, shapes }));
  return drawingsIn([...now, ...saved], range);
}

/** The clip as a link stores it. `steamId` null: the whole map. */
export function replayClipShare(
  round: Pick<RoundData, "frames" | "kills">,
  range: ClipRange,
  steamId: string | null,
  drawings: ClipDrawing[]
): ClipShare {
  const kills = steamId ? killsIn(round, range, steamId) : [];
  return {
    ...range,
    segments: [{ ...range }],
    focus: range.from,
    kind: "replay",
    kills: Math.min(10, kills.length),
    marks: kills.slice(-10),
    follow: steamId != null,
    ...(drawings.length ? { drawings } : {}),
  };
}
