/**
 * The one frame that stands for a clip: the picture of a link on Discord.
 * Never outside what the clip plays. Pure, covered by `npm run test:social`.
 */
import { TICK_RATE, type KillEvent } from "@/lib/replay/types";
import { tickAtTime, clipDuration, type ClipDrawing, type ClipShare } from "./clip";

/** Kills this close before the frame are drawn with their lines, like in the film. */
const SHOWN_S = 4;

type Played = Pick<ClipShare, "segments" | "from" | "to">;

/** What the author drew, for the picture: not from a part that was cut out. */
export function posterDrawing(clip: Played & Pick<ClipShare, "drawings">): ClipDrawing | null {
  const cut = (tick: number) => tick > clip.from && tick < clip.to && !isPlayed(clip, tick);
  return clip.drawings?.find((d) => !cut(d.tick)) ?? null;
}

const isPlayed = (clip: Played, tick: number) => clip.segments.some((s) => tick >= s.from && tick <= s.to);

type PosterKill = Pick<KillEvent, "tick" | "attackerSteamId">;

export interface Poster {
  tick: number;
  /** Kills to draw. */
  kills: number[];
}

/**
 * A drawing is what its author wants to show, so it comes first; then the
 * moment with the most kills just behind it (the later on a tie), then the
 * clip's own moment, then the middle. `heroes` null: everybody's kills.
 */
export function posterOf(clip: Pick<ClipShare, "segments" | "focus" | "from" | "to" | "drawings" | "kind">, kills: readonly PosterKill[], heroes: readonly string[] | null): Poster {
  const shown = kills
    .filter((k) => isPlayed(clip, k.tick) && k.attackerSteamId !== "" && (!heroes || heroes.includes(k.attackerSteamId)))
    .map((k) => k.tick)
    .sort((a, b) => a - b);
  const before = (tick: number) => shown.filter((k) => k <= tick && tick - k <= SHOWN_S * TICK_RATE);

  const drawn = posterDrawing(clip);
  if (drawn) {
    const tick = Math.min(clip.to, Math.max(clip.from, drawn.tick));
    return { tick, kills: before(tick) };
  }
  // A mistake is about its own moment, whoever got a kill around it.
  if (clip.kind !== "finding" && shown.length) {
    const best = shown.reduce((a, k) => (before(k).length >= before(a).length ? k : a));
    return { tick: best, kills: before(best) };
  }
  const tick = clip.focus > clip.from && clip.focus < clip.to ? clip.focus : tickAtTime(clip.segments, clipDuration(clip.segments) / 2);
  return { tick, kills: before(tick) };
}
