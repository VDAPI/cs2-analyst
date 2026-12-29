/**
 * Jumps to an event of the round: they land a little before it, so until it
 * happens the timeline has to point at it and not at the previous one.
 */
import { create } from "zustand";
import { LEAD_S } from "@/app/(dashboard)/replay/[matchId]/replay-context";
import { TICK_RATE } from "@/lib/replay/types";
import { useReplayPlayer } from "@/stores/replay-player";

export const LEAD = LEAD_S * TICK_RATE;

export interface Aim {
  tick: number;
  /** `RoundEvent.key`; null before the first jump. */
  key: string | null;
}

export const useAim = create<Aim>(() => ({ tick: 0, key: null }));

export function goBefore({ tick, key }: { tick: number; key: string }) {
  useAim.setState({ tick, key });
  useReplayPlayer.getState().seek(tick - LEAD);
}

/** The jump's event is still ahead at `tick`. */
export const isAhead = (aim: Aim, tick: number): boolean => aim.key !== null && tick < aim.tick && tick >= aim.tick - LEAD - 1;
