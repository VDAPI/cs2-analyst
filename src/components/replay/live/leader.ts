/**
 * Sends the leader's replay to the team: at once when something happens, at
 * most ten times a second while the camera, the pencil or the pointer moves,
 * and a slow beat in between. No React.
 */
import { clockSeconds } from "@/lib/replay/clock";
import { LEADER_BEAT_MS, type LeaderNotes, type LiveCursor, type LiveState } from "@/lib/replay/live";
import { leaderTick, nextSeq } from "@/lib/replay/live-sync";
import { TICK_RATE } from "@/lib/replay/types";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import type { Stage } from "../stage/stage-context";
import { afterFrame } from "./after-frame";
import type { LiveConnection, PostResult } from "./connection";

const FAST_MS = 100;
const RETRY_MS = 1_000;
/** Over the request limit: the pointer keeps quiet, so that the rounds and pauses still get through. */
const CURSOR_PAUSE_MS = 10_000;
/** Off the path the viewers extrapolate by more than this (seconds of watching) = a jump. */
const JUMP_S = 0.08;

export type Refusal = "taken" | "handed" | "ended";

/** The leader's open note and sketch. */
export type OwnNotes = Omit<LeaderNotes, "round" | "note"> & { note: string | null };

export interface LeaderHandlers {
  /** `taken`: leads from another device now. `handed`: somebody else leads. */
  onRefused: (reason: Refusal) => void;
}

export class Leader {
  private seq = 0;
  private lastSent = 0;
  private sent: { state: LiveState; at: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private due = 0;
  private urgent = false;
  private flying = 0;
  private flyingShapes = false;
  private again = false;
  private notes: OwnNotes = { note: null, drawing: false, shapes: [] };
  private shapesDirty = true;
  private stops: (() => void)[] = [];
  private active = false;
  private cursor: LiveCursor | null = null;
  private cursorDirty = false;
  private cursorTimer: ReturnType<typeof setTimeout> | null = null;
  private cursorFlying = false;
  private lastCursor = 0;
  /** What the team sees while the leader does something of their own. */
  private held: LiveState | null = null;

  constructor(
    private readonly key: string,
    private readonly stage: Stage,
    private readonly link: LiveConnection,
    private readonly handlers: LeaderHandlers
  ) {}

  start(lastSeq: number, notes: OwnNotes) {
    this.active = true;
    this.seq = lastSeq;
    this.notes = notes;
    this.stops = [
      useReplayPlayer.subscribe((s, prev) => {
        if (this.held) return;
        if (s.playing !== prev.playing || s.speed !== prev.speed || s.selected !== prev.selected || s.roundNumber !== prev.roundNumber || s.status !== prev.status) {
          this.schedule(0);
        } else if (s.tick !== prev.tick && this.jumped()) this.schedule(FAST_MS);
      }),
      this.stage.onViewChange(() => this.schedule(FAST_MS)),
    ];
    this.schedule(0);
  }

  stop() {
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.cursorTimer) clearTimeout(this.cursorTimer);
    this.timer = this.cursorTimer = null;
    this.stops.forEach((f) => f());
    this.stops = [];
  }

  setNotes(next: OwnNotes) {
    const { note, drawing, shapes } = this.notes;
    const redrawn = next.shapes !== shapes && next.shapes.length + shapes.length > 0;
    if (!redrawn && next.note === note && next.drawing === drawing) return;
    this.notes = next;
    if (redrawn) this.shapesDirty = true;
    if (this.active) this.schedule(FAST_MS);
  }

  /** Where the leader points. Goes with the next state, or by itself when there is none. */
  setCursor(cursor: LiveCursor) {
    this.cursor = cursor;
    this.cursorDirty = true;
    this.planCursor();
  }

  /** The team stands paused at this moment until `hold(false)`; the beat goes on. */
  hold(on: boolean) {
    if (on === (this.held !== null)) return;
    this.held = on ? { ...this.read(), playing: false } : null;
    if (this.active) this.schedule(0);
  }

  /** The connection came back: say everything again. */
  resend() {
    this.shapesDirty = true;
    if (this.active) this.schedule(0);
  }

  // ── Inside ───────────────────────────────────────────────

  private jumped(): boolean {
    const { round, speed } = useReplayPlayer.getState();
    if (!round || !this.sent) return true;
    const expected = leaderTick(this.sent.state, this.sent.at, this.link.now(), round);
    return Math.abs(expected - playhead()) > JUMP_S * TICK_RATE * speed;
  }

  /** Sends `gap` ms after the last message at the earliest; an earlier plan stays. */
  private schedule(gap: number) {
    if (gap === 0) this.urgent = true;
    const due = Math.max(Date.now(), this.lastSent + gap);
    if (this.timer && this.due <= due) return;
    if (this.timer) clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => void this.send(), due - Date.now());
  }

  /** Now, on the server clock, with the playhead up to date. */
  private moment(): Promise<number> {
    if (!useReplayPlayer.getState().playing || document.hidden) return Promise.resolve(this.link.now());
    return new Promise((resolve) => {
      // A frame that never comes (the tab got hidden) must not stop the beat.
      const timer = setTimeout(() => resolve(this.link.now()), 250);
      afterFrame((ts) => {
        clearTimeout(timer);
        resolve(this.link.now() - (performance.now() - ts));
      });
    });
  }

  /**
   * The pointer has a request of its own, one at a time, so it never holds up
   * a state; a state on its way within 100 ms takes it along.
   */
  private planCursor() {
    if (!this.active || !this.cursorDirty || this.held || this.cursorTimer || this.cursorFlying) return;
    const due = Math.max(Date.now(), Math.max(this.lastSent, this.lastCursor) + FAST_MS);
    this.cursorTimer = setTimeout(() => void this.sendCursor(), due - Date.now());
  }

  private async sendCursor() {
    this.cursorTimer = null;
    const { cursor } = this;
    if (!this.active || !this.cursorDirty || !cursor || this.held) return;
    this.cursorDirty = false;
    this.cursorFlying = true;
    this.lastCursor = Date.now();
    const result = await this.link.post("/state", { key: this.key, cursor });
    this.cursorFlying = false;
    if (!this.active) return;
    const refused = refusal(result);
    if (refused) return this.handlers.onRefused(refused);
    if (result.status === 429) this.lastCursor = Date.now() + CURSOR_PAUSE_MS;
    this.planCursor();
  }

  private read(): LiveState {
    if (this.held) return this.held;
    const s = useReplayPlayer.getState();
    const loading = s.status !== "ready";
    return {
      round: s.roundNumber,
      tick: loading ? 0 : playhead(),
      playing: s.playing && !loading,
      speed: s.speed,
      selected: s.selected,
      view: this.stage.getView(),
      note: this.notes.note,
      drawing: this.notes.drawing,
      ...(loading || !s.round ? { loading: true } : { clock: Math.round(clockSeconds(s.round, playhead()) * 10) / 10 }),
    };
  }

  private async send() {
    this.timer = null;
    const { urgent } = this;
    this.urgent = false;
    // One message on its way is enough, except for a pause or a jump. A
    // drawing on its way must not be overtaken: the older one is dropped.
    if (this.flying > 1 || (this.flying === 1 && (!urgent || this.flyingShapes))) {
      this.again = true;
      return;
    }
    this.flying++;
    const at = await this.moment();
    if (!this.active) return void this.flying--;
    const state = this.read();
    this.seq = nextSeq(this.seq, at);
    // A drawing of another moment would lie on the held one.
    const withShapes = this.shapesDirty && !this.held;
    const { shapes } = this.notes;
    if (withShapes) this.shapesDirty = false;
    this.sent = { state, at };
    this.lastSent = Date.now();
    this.flyingShapes = withShapes;
    const cursor = this.cursorDirty && !this.held && this.cursor ? this.cursor : undefined;
    if (cursor) this.cursorDirty = false;
    const result = await this.link.post("/state", { key: this.key, at, seq: this.seq, state: withShapes ? { ...state, shapes } : state, cursor });
    this.flying--;
    this.flyingShapes = false;
    if (!this.active) return;
    if (!result.ok) {
      if (withShapes) this.shapesDirty = true;
      const refused = refusal(result);
      if (refused) return this.handlers.onRefused(refused);
    }
    this.schedule(!result.ok ? RETRY_MS : this.again ? FAST_MS : LEADER_BEAT_MS);
    this.again = false;
  }
}

function refusal(r: PostResult): Refusal | null {
  if (r.status === 404) return "ended";
  if (r.status !== 409) return null;
  const error = (r.body as { error?: string } | null)?.error;
  return error === "taken" || error === "handed" ? error : "ended";
}
