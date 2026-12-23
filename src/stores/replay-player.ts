/**
 * Replay playback (one per page). The exact position lives outside React in
 * `playhead`: the canvas reads it on every animation frame. The store's `tick`
 * is the same position for the interface, refreshed at most UI_HZ times a
 * second while playing and at once on every jump, so the panels never re-render
 * sixty times a second.
 */
import { create } from "zustand";
import { fetchRoundData } from "@/lib/replay/fetch-round";
import { freezeEndTick } from "@/lib/replay/clock";
import { TICK_RATE, type RoundData } from "@/lib/replay/types";
import type { FindingView } from "@/lib/findings/view";

export const SPEEDS = [0.5, 1, 2, 4] as const;
/** Every 8th tick: turning reads smoothly and a round stays under 60 KB. */
export const REPLAY_INTERVAL = 8;
const UI_HZ = 10;

/** A round ready to play. */
export interface LoadedRound extends RoundData {
  matchId: string;
  number: number;
  /** End of freeze time: where playback starts. */
  freezeEnd: number;
}

export interface ReplayLayers {
  names: boolean;
  grenades: boolean;
  sight: boolean;
}

interface ReplayPlayerState {
  round: LoadedRound | null;
  /** The round being shown or loaded. */
  roundNumber: number;
  status: "idle" | "loading" | "ready" | "error";
  /** Interface position, see the file comment. */
  tick: number;
  playing: boolean;
  speed: number;
  /** Selected player (tap on the map or a roster row). */
  selected: string | null;
  layers: ReplayLayers;
  /** Every finding of the match, loaded once. */
  findings: FindingView[];
  /** Finding picked from the list or the timeline. */
  activeFindingId: string | null;

  /** `at`: tick to stand on (default: end of freeze time). */
  loadRound: (matchId: string, round: number, opts?: { at?: number; play?: boolean }) => Promise<void>;
  loadFindings: (matchId: string) => Promise<void>;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setSpeed: (speed: number) => void;
  /** Exact jump, clamped to the round. */
  seek: (tick: number) => void;
  seekBy: (seconds: number) => void;
  /** Moves the playhead by real time; called by the animation loop only. */
  advance: (elapsedMs: number) => void;
  /** Same player again = deselect. */
  select: (steamId: string | null) => void;
  setSelected: (steamId: string | null) => void;
  setLayer: (layer: keyof ReplayLayers, on: boolean) => void;
  setActiveFinding: (id: string | null) => void;
  reset: () => void;
}

let position = 0;
/** Exact position in ticks (fractional), for the canvas. */
export const playhead = (): number => position;

/** Latest-wins: a slow round of one match never lands on another viewer. */
let roundRequest: AbortController | null = null;
let findingsRequest: AbortController | null = null;

const INITIAL = {
  round: null,
  roundNumber: 1,
  status: "idle" as const,
  tick: 0,
  playing: false,
  speed: 1,
  selected: null,
  layers: { names: true, grenades: true, sight: true },
  findings: [],
  activeFindingId: null,
};

const clampTo = (r: LoadedRound, tick: number) => Math.min(r.endTick, Math.max(r.startTick, tick));

export const useReplayPlayer = create<ReplayPlayerState>((set, get) => {
  const jump = (tick: number) => {
    position = tick;
    set({ tick });
  };

  return {
    ...INITIAL,

    loadRound: async (matchId, number, opts = {}) => {
      const same = get().round;
      if (same && same.matchId === matchId && same.number === number && get().status === "ready") {
        jump(clampTo(same, opts.at ?? same.freezeEnd));
        if (opts.play != null) set({ playing: opts.play });
        return;
      }
      roundRequest?.abort();
      const req = new AbortController();
      roundRequest = req;
      set({ status: "loading", playing: false, roundNumber: number });
      try {
        const data = await fetchRoundData(matchId, number, { interval: REPLAY_INTERVAL, signal: req.signal });
        if (roundRequest !== req) return;
        roundRequest = null;
        const round: LoadedRound = { ...data, matchId, number, freezeEnd: freezeEndTick(data.frames, data.startTick) };
        position = clampTo(round, opts.at ?? round.freezeEnd);
        set({ round, status: "ready", tick: position, playing: opts.play ?? false });
      } catch {
        if (roundRequest !== req) return; // superseded or reset
        roundRequest = null;
        position = 0;
        set({ round: null, status: "error", tick: 0 });
      }
    },

    loadFindings: async (matchId) => {
      findingsRequest?.abort();
      const req = new AbortController();
      findingsRequest = req;
      try {
        const res = await fetch(`/api/matches/${matchId}/findings`, { signal: req.signal });
        const data = res.ok ? ((await res.json()) as { findings?: FindingView[] }) : {};
        if (findingsRequest === req) set({ findings: data.findings ?? [] });
      } catch {
        if (findingsRequest === req) set({ findings: [] });
      } finally {
        if (findingsRequest === req) findingsRequest = null;
      }
    },

    play: () => {
      const { round } = get();
      if (!round || round.frames.length < 2) return;
      // Play at the end of the round starts it over.
      // (A surrender in freeze time ends it before the usual start.)
      if (position >= round.endTick) jump(round.freezeEnd < round.endTick ? round.freezeEnd : round.startTick);
      set({ playing: true });
    },
    pause: () => set({ playing: false, tick: position }),
    togglePlay: () => (get().playing ? get().pause() : get().play()),
    setSpeed: (speed) => set({ speed }),

    seek: (tick) => {
      const { round } = get();
      if (round) jump(clampTo(round, tick));
    },
    seekBy: (seconds) => get().seek(position + seconds * TICK_RATE),

    advance: (elapsedMs) => {
      const { round, playing, speed, tick } = get();
      if (!round || !playing) return;
      position += (elapsedMs / 1000) * TICK_RATE * speed;
      if (position >= round.endTick) {
        position = round.endTick;
        set({ playing: false, tick: position });
      } else if (Math.abs(position - tick) >= (TICK_RATE * speed) / UI_HZ) {
        set({ tick: position });
      }
    },

    select: (steamId) => set((s) => ({ selected: s.selected === steamId ? null : steamId })),
    setSelected: (steamId) => set({ selected: steamId }),
    setLayer: (layer, on) => set((s) => ({ layers: { ...s.layers, [layer]: on } })),
    setActiveFinding: (id) => set({ activeFindingId: id }),

    reset: () => {
      roundRequest?.abort();
      findingsRequest?.abort();
      roundRequest = null;
      findingsRequest = null;
      position = 0;
      set(INITIAL);
    },
  };
});
