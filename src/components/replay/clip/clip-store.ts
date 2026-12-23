/**
 * The clip being cut out of the round on the screen (one per page, like the
 * replay-player store). Opening it remembers where playback stood; closing
 * puts it back.
 */
import { create } from "zustand";
import { lastSeconds, moveEdge, type ClipEdge, type ClipRange } from "@/lib/clips/range";
import { playhead, useReplayPlayer, type LoadedRound } from "@/stores/replay-player";

/** After the end was moved, the loop goes on from this much before it. */
const REPLAY_END_TICKS = 96;

interface ClipState {
  /** Null = closed. */
  range: ClipRange | null;
  /** The round the range is of. */
  round: number;
  /** The film shows the whole map even though a player is selected. */
  wholeMap: boolean;
  /** Being saved to a file: nothing may change. */
  recording: boolean;
  back: { tick: number; speed: number } | null;

  /** The last seconds before now; false when there is nothing to cut. */
  open: () => boolean;
  /** `restore: false`: playback belongs to somebody else by now. */
  close: (opts?: { restore?: boolean }) => void;
  setWholeMap: (on: boolean) => void;
  setRecording: (on: boolean) => void;
  /** Moves one edge and shows its frame. */
  drag: (edge: ClipEdge, tick: number) => void;
  /** The edge was let go: play from where one sees what changed. */
  settle: (edge: ClipEdge, play: boolean) => void;
}

export const roundBounds = (r: Pick<LoadedRound, "freezeEnd" | "startTick" | "endTick">): ClipRange => ({
  from: r.freezeEnd < r.endTick ? r.freezeEnd : r.startTick,
  to: r.endTick,
});

export const useClipStore = create<ClipState>((set, get) => ({
  range: null,
  round: 0,
  wholeMap: false,
  recording: false,
  back: null,

  open: () => {
    // A viewer of a live session goes on alone from here (LiveController.touched).
    useReplayPlayer.getState().pause();
    const p = useReplayPlayer.getState();
    if (!p.round || p.status !== "ready" || p.round.frames.length < 2) return false;
    const tick = playhead();
    set({ range: lastSeconds(tick, roundBounds(p.round)), round: p.round.number, wholeMap: false, back: { tick, speed: p.speed } });
    return true;
  },
  close: ({ restore = true } = {}) => {
    const { range, back, round } = get();
    if (!range) return;
    set({ range: null, back: null, recording: false });
    if (!restore || !back) return;
    const p = useReplayPlayer.getState();
    p.setSpeed(back.speed);
    if (p.round?.number === round && p.roundNumber === round) {
      p.pause();
      p.seek(back.tick);
    }
  },
  setWholeMap: (wholeMap) => set({ wholeMap }),
  setRecording: (recording) => set({ recording }),
  drag: (edge, tick) => {
    const { range, recording } = get();
    const { round, playing, pause, seek } = useReplayPlayer.getState();
    if (!range || !round || recording) return;
    const next = moveEdge(range, edge, tick, roundBounds(round));
    if (playing) pause();
    seek(next[edge]);
    if (next[edge] !== range[edge]) set({ range: next });
  },
  settle: (edge, play) => {
    const { range } = get();
    if (!range || !play) return;
    const p = useReplayPlayer.getState();
    p.seek(edge === "from" ? range.from : Math.max(range.from, range.to - REPLAY_END_TICKS));
    p.play();
  },
}));

export const useClipOpen = (): boolean => useClipStore((s) => s.range !== null);
