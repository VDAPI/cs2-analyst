/**
 * What a clip or moment link may read of its round: the seconds it plays.
 * The replay data routes cut their answers with this, because the page alone
 * doesn't: anyone can call them with the link's token. Pure, server only (zod);
 * `npm run test:social`.
 */
import { parseClipShare } from "@/lib/clips/clip-schema";
import { cloudTicks } from "@/lib/canvas/scene-round";
import { TICK_RATE, type KillEvent, type ReplayGrenadeEvent } from "@/lib/replay/types";
import { momentRange, type TickWindow } from "./share";

/** The player asks for one stored sample (4 ticks) on each side, so the first and the last frame have a neighbour to glide to; replay data sampled every 8 ticks needs two. */
const MARGIN = 8;
/** A kill stays in the corner of the film this long: one just before the start still shows, with its killer. */
const FEED_TICKS = 4 * TICK_RATE;
/** HE and flash: the burst of light. */
const BLAST_TICKS = TICK_RATE / 2;

/** Null: this link opens nothing (a broken row). Never called for report links, which read the whole match. */
export function shareWindow(share: { kind: string; tick: number | null; clip: unknown }): TickWindow | null {
  const played = share.kind === "clip" ? parseClipShare(share.clip) : share.kind === "moment" && share.tick != null ? momentRange(share.tick) : null;
  return played && { from: played.from - MARGIN, to: played.to + MARGIN };
}

/** The part of `asked` the window lets through; an end that isn't a number means "as much as I may". */
export function clampToWindow(asked: TickWindow, window: TickWindow): TickWindow {
  return {
    from: Number.isFinite(asked.from) ? Math.max(asked.from, window.from) : window.from,
    to: Number.isFinite(asked.to) ? Math.min(asked.to, window.to) : window.to,
  };
}

/** Kills up to the end of the window. Of those long before it only the body is left: who lies where. */
export function killsInWindow(kills: readonly KillEvent[], window: TickWindow): KillEvent[] {
  return kills
    .filter((k) => k.tick <= window.to)
    .map((k) =>
      k.tick >= window.from - FEED_TICKS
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

/** Grenades something of which is on the map during the window: in the air, going off, or still smoking or burning. */
export function grenadesInWindow<G extends Thrown>(grenades: readonly G[], window: TickWindow): G[] {
  return grenades.filter((g) => (g.throwTick ?? g.tick) <= window.to && g.tick + Math.max(BLAST_TICKS, stays(g)) >= window.from);
}
