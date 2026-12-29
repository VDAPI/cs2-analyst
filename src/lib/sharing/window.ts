/**
 * What a clip or moment link may read of its round: the seconds it plays, as a
 * list, because a clip can have parts cut out of its middle. The replay data
 * routes cut their answers with this, because the page alone doesn't: anyone
 * can call them with the link's token. Pure, server only (zod);
 * `npm run test:social`.
 */
import { parseClipShare } from "@/lib/clips/clip-schema";
import { CAMERA_SMOOTH_S } from "@/lib/clips/clip";
import { cloudTicks } from "@/lib/canvas/scene-round";
import { TICK_RATE, type KillEvent, type ReplayGrenadeEvent } from "@/lib/replay/types";
import { momentRange, type TickWindow } from "./share";

/** The player asks for one stored sample (4 ticks) on each side, so the first and the last frame have a neighbour to glide to; replay data sampled every 8 ticks needs two. */
const MARGIN = 8;
/** Positions around a cut that the camera averages: without them it would jerk there. */
const CAMERA_TICKS = Math.ceil(CAMERA_SMOOTH_S * TICK_RATE);
/** A kill stays in the corner of the film this long: one just before the start still shows, with its killer. */
const FEED_TICKS = 4 * TICK_RATE;
/** HE and flash: the burst of light. */
const BLAST_TICKS = TICK_RATE / 2;

const within = (tick: number, windows: readonly TickWindow[]) => windows.some((w) => tick >= w.from && tick <= w.to);

/** In order, never empty. Null: this link opens nothing (a broken row). Never called for report links, which read the whole match. */
export function shareWindows(share: { kind: string; tick: number | null; clip: unknown }): TickWindow[] | null {
  const played = share.kind === "clip" ? parseClipShare(share.clip)?.segments : share.kind === "moment" && share.tick != null ? [momentRange(share.tick)] : null;
  return played?.map((s) => ({ from: s.from - MARGIN, to: s.to + MARGIN })) ?? null;
}

/** The last tick the link may know of. */
export const windowsEnd = (windows: readonly TickWindow[]): number => windows[windows.length - 1].to;

/** Which of these frames the link gets: its seconds, and at a cut the little the camera needs. An end of `asked` that isn't a number means "as much as I may". */
export function framesInWindows<F extends { tick: number }>(frames: readonly F[], asked: TickWindow, windows: readonly TickWindow[]): F[] {
  const wide = windows.map((w, i) => ({ from: w.from - (i > 0 ? CAMERA_TICKS : 0), to: w.to + (i < windows.length - 1 ? CAMERA_TICKS : 0) }));
  return frames.filter((f) => !(f.tick < asked.from) && !(f.tick > asked.to) && within(f.tick, wide));
}

/** Kills up to the end of the film. Of those it doesn't show (long before it, or cut out) only the body is left: who lies where. */
export function killsInWindows(kills: readonly KillEvent[], windows: readonly TickWindow[]): KillEvent[] {
  const start = windows[0].from;
  const shown = [{ from: start - FEED_TICKS, to: start }, ...windows];
  return kills
    .filter((k) => k.tick <= windowsEnd(windows))
    .map((k) =>
      within(k.tick, shown)
        ? k
        : { ...k, attackerSteamId: "", attackerName: "", attackerX: 0, attackerY: 0, attackerZ: 0, victimName: "", weapon: "", headshot: false }
    );
}

interface Thrown {
  tick: number;
  throwTick: number | null;
  type: string;
  duration: number | null;
}
/** `cloudTicks` reads the type and the duration only. */
const stays = (g: Thrown) => cloudTicks(g as unknown as ReplayGrenadeEvent);

/** Grenades something of which is on the map in the film: in the air, going off, or still smoking or burning. */
export function grenadesInWindows<G extends Thrown>(grenades: readonly G[], windows: readonly TickWindow[]): G[] {
  return grenades.filter((g) => windows.some((w) => (g.throwTick ?? g.tick) <= w.to && g.tick + Math.max(BLAST_TICKS, stays(g)) >= w.from));
}

/** Is it seen in the air? If not, where it was thrown from stays out of the answer. */
export const flightInWindows = (g: Thrown, windows: readonly TickWindow[]) => g.throwTick != null && windows.some((w) => g.throwTick! <= w.to && g.tick >= w.from);
