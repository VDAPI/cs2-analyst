/**
 * Puts this replay where the leader is and keeps it there: the round, the
 * tick, play and pause, speed, camera, selected player. No React.
 */
import { correction, leaderTick } from "@/lib/replay/live-sync";
import type { LiveState } from "@/lib/replay/live";
import { TICK_RATE } from "@/lib/replay/types";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import type { Stage } from "../stage/stage-context";
import { afterFrame } from "./after-frame";

/** A round that failed to load is tried again after this. */
const RELOAD_MS = 3_000;

export class Follower {
  private state: LiveState | null = null;
  private at = 0;
  private cancelFrame: (() => void) | null = null;
  private last = 0;
  private active = false;
  private stopStore: (() => void) | null = null;
  private selected: string | null | undefined = undefined;
  private failedAt = 0;
  /** Our own changes to the store, so they don't count as the viewer's. */
  private depth = 0;

  constructor(
    private readonly matchId: string,
    private readonly stage: Stage,
    private readonly now: () => number
  ) {}

  get applying(): boolean {
    return this.depth > 0;
  }

  update(state: LiveState, at: number) {
    this.state = state;
    this.at = at;
    if (!this.active) return;
    this.showView();
    this.showSelected();
    this.settle();
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.selected = undefined;
    document.addEventListener("visibilitychange", this.onVisible);
    // The round finished loading (or failed): take the place in it.
    this.stopStore = useReplayPlayer.subscribe((s, prev) => {
      if (s.status === prev.status || this.applying) return;
      if (s.status === "error") this.failedAt = Date.now();
      this.settle();
    });
    this.showView();
    this.showSelected();
    this.settle();
  }

  stop() {
    this.active = false;
    this.stopStore?.();
    this.stopStore = null;
    document.removeEventListener("visibilitychange", this.onVisible);
    this.cancelFrame?.();
    this.cancelFrame = null;
  }

  /** Runs `fn` as ours. */
  own<T>(fn: () => T): T {
    this.depth++;
    try {
      return fn();
    } finally {
      this.depth--;
    }
  }

  // ── Inside ───────────────────────────────────────────────

  private onVisible = () => {
    if (!document.hidden) this.settle();
  };

  /** `ago`: ms before now. */
  private target(ago = 0): number | null {
    const { round } = useReplayPlayer.getState();
    return this.state && round ? leaderTick(this.state, this.at, this.now() - ago, round) : null;
  }

  private settle() {
    const { state } = this;
    // The map pauses in a hidden tab; it catches up when it is back.
    if (!state || !this.active || document.hidden) return;
    const s = useReplayPlayer.getState();
    const here = s.roundNumber === state.round && s.status !== "idle";
    if (!here || (s.status === "error" && Date.now() - this.failedAt > RELOAD_MS)) {
      void this.own(() => s.loadRound(this.matchId, state.round, state.loading ? {} : { at: state.tick }));
      return;
    }
    if (s.status !== "ready" || !s.round || state.loading) return;

    const target = this.target() ?? 0;
    const canPlay = s.round.frames.length > 1 && target < s.round.endTick;
    this.own(() => {
      if (s.speed !== state.speed) s.setSpeed(state.speed);
      if (state.playing && canPlay) {
        if (!s.playing) {
          s.seek(target);
          // Not play(): near the end it would start the round over.
          useReplayPlayer.setState({ playing: true });
        }
        this.run();
      } else {
        if (s.playing) s.pause();
        if (Math.abs(playhead() - target) > 0.01) s.seek(target);
      }
    });
  }

  private run() {
    if (this.cancelFrame) return;
    this.last = performance.now();
    this.cancelFrame = afterFrame(this.frame);
  }

  private frame = (time: number) => {
    this.cancelFrame = null;
    const s = useReplayPlayer.getState();
    if (!this.active || !s.playing || !this.state?.playing) return;
    const dt = Math.min(0.25, Math.max(0, time - this.last) / 1000);
    this.last = time;
    const target = this.target(performance.now() - time);
    if (target != null) {
      const fix = correction(target - playhead(), s.speed, dt);
      if (fix.type === "jump") this.own(() => s.seek(this.target() ?? target));
      else if (fix.type === "nudge") s.advance((fix.ticks / (TICK_RATE * s.speed)) * 1000);
    }
    this.cancelFrame = afterFrame(this.frame);
  };

  private showView() {
    if (this.state) this.stage.setView(this.state.view, { follow: true });
  }

  /** Only when the leader picks somebody: a player may keep their own marker on. */
  private showSelected() {
    const next = this.state?.selected ?? null;
    if (next === this.selected) return;
    const first = this.selected === undefined;
    this.selected = next;
    if (next || !first) useReplayPlayer.getState().setSelected(next);
  }
}
