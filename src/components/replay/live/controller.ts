/**
 * One match's live session in this tab: who leads, whether we lead, follow or
 * look around alone, and the switches between them. No React; the components
 * read `getView()` through `subscribe`.
 */
import { clockAt, fmtClock } from "@/lib/replay/clock";
import { LEADER_AWAY_MS } from "@/lib/live/rules";
import type { LeaderNotes, LiveCursor, LiveEvent, LiveMember, LiveSession, LiveState } from "@/lib/replay/live";
import type { CursorTrail, CursorView } from "@/lib/replay/live-cursor";
import { isNewer, leaderClock, leaderTick } from "@/lib/replay/live-sync";
import type { NoteShape } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import type { Stage } from "../stage/stage-context";
import { LiveConnection, type LinkStatus, type PostResult } from "./connection";
import type { Follower } from "./follower";
import type { Leader, OwnNotes, Refusal } from "./leader";
import { forget, recall, remember } from "./memory";

export type LiveRole = "none" | "leading" | "following" | "solo";

export interface LiveView {
  session: LiveSession | null;
  role: LiveRole;
  members: LiveMember[];
  /** Stays true for a moment after they vanished. */
  leaderOnline: boolean;
  team: { userId: string; name: string }[];
  link: LinkStatus;
  /** The server can't reach Redis. */
  down: boolean;
  /** Starting or taking over. */
  busy: boolean;
  /** Started just now, nobody has the link yet. */
  fresh: boolean;
}

/** `leads`: somebody else took over. */
export type LiveNotice = "leads" | "ended" | "gone" | "taken" | "occupied" | "waiting" | "down" | "failed";

export interface ControllerOptions {
  matchId: string;
  userId: string;
  stage: Stage;
  /** Opened from an invitation (?live=1): join as soon as there is a session. */
  autoJoin: boolean;
  onNotice: (notice: LiveNotice, leader?: string) => void;
}

type Tools = typeof import("./session-tools");
let tools: Promise<Tools> | null = null;
/** Following, leading and the pointer: downloaded when there is a session. */
const loadTools = () =>
  (tools ??= import("./session-tools").catch((err: unknown) => {
    tools = null; // the next try may work
    throw err;
  }));

const EMPTY: LiveView = {
  session: null,
  role: "none",
  members: [],
  leaderOnline: false,
  team: [],
  link: "closed",
  down: false,
  busy: false,
  fresh: false,
};
const NO_SHAPES: NoteShape[] = [];
const NO_NOTES: OwnNotes = { note: null, drawing: false, shapes: NO_SHAPES };
/** What the viewer touches when they want to look around alone. */
const CONTROLS = ["seek", "seekBy", "play", "pause", "togglePlay", "setSpeed", "loadRound"] as const;

export class LiveController {
  private view: LiveView = EMPTY;
  private listeners = new Set<() => void>();
  private noteListeners = new Set<() => void>();
  private leaderListeners = new Set<() => void>();
  private link: LiveConnection;
  private mounted = false;
  /** Null until the tools are here. */
  private follower: Follower | null = null;
  private trail: CursorTrail | null = null;
  private leader: Leader | null = null;
  private conn: string | null = null;
  private seq = 0;
  private state: LiveState | null = null;
  private at = 0;
  private autoJoin: boolean;
  private waited = false;
  private notes: OwnNotes = NO_NOTES;
  private held = false;
  private vanished: ReturnType<typeof setTimeout> | null = null;
  /** We ended it: no need to be told. */
  private ending = false;
  private stops: (() => void)[] = [];

  constructor(private readonly options: ControllerOptions) {
    this.autoJoin = options.autoJoin;
    this.link = new LiveConnection(`/api/matches/${options.matchId}/live`, {
      onEvent: this.onEvent,
      onStatus: (link) => this.set({ link }),
      announce: () => this.announce(),
    });
  }

  // ── For the components ───────────────────────────────────

  getView = (): LiveView => this.view;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  /** Somebody saved or removed a note. */
  onNotes = (cb: () => void) => {
    this.noteListeners.add(cb);
    return () => void this.noteListeners.delete(cb);
  };
  /** The leader's place or notes changed. */
  onLeader = (cb: () => void) => {
    this.leaderListeners.add(cb);
    return () => void this.leaderListeners.delete(cb);
  };

  mount(): () => void {
    this.mounted = true;
    this.link.open();
    const onVisibility = () => {
      // Six streams is all a browser gives one address over HTTP/1.1: a tab
      // in the background that isn't in a session lets its own go.
      if (this.view.role !== "none") return;
      if (document.hidden) this.link.close();
      else this.link.open();
    };
    document.addEventListener("visibilitychange", onVisibility);
    this.stops = [
      () => document.removeEventListener("visibilitychange", onVisibility),
      this.options.stage.onViewChange(() => this.touched()),
      this.watchControls(),
    ];
    return () => {
      this.mounted = false;
      this.stops.forEach((f) => f());
      this.stops = [];
      this.forgetVanished();
      this.leader?.stop();
      this.leader = null;
      this.follower?.stop();
      this.link.close();
      this.view = EMPTY;
      this.conn = null;
      this.seq = 0;
    };
  }

  /** Start a session, or lead the one going on from this device, whoever leads it now. */
  async lead() {
    if (this.view.busy) return;
    this.set({ busy: true });
    void loadTools().catch(() => {});
    const { session } = this.view;
    const res = await this.link.post("", { take: session !== null && !this.isMine(session) });
    const key = (res.body as { key?: string } | null)?.key;
    if (res.ok && key) {
      remember(this.options.matchId, { mode: "lead", key });
      this.set({ fresh: session === null });
      await this.takeLead(key);
    } else this.options.onNotice(res.status === 409 ? "occupied" : res.status === 503 ? "down" : "failed");
    this.set({ busy: false });
  }

  async end() {
    this.ending = true;
    const res = await this.link.post("", null, "DELETE");
    if (res.ok) return;
    this.ending = false;
    this.options.onNotice("failed");
  }

  /** Join, or come back to the leader. */
  follow() {
    if (!this.view.session) return;
    this.leader?.stop();
    this.leader = null;
    remember(this.options.matchId, { mode: "follow" });
    this.set({ role: "following" });
    void this.announce();
    void this.startFollowing();
  }

  alone() {
    if (this.view.role !== "following") return;
    this.follower?.stop();
    this.trail?.clear();
    this.set({ role: "solo" });
    void this.announce();
    this.options.stage.invalidate();
  }

  /** While we play something only for ourselves (a clip's loop) the team we lead sees a pause. */
  hold(on: boolean) {
    this.held = on;
    this.leader?.hold(on);
  }

  /** Our open note and the drawing in progress (leader). */
  setNotes(notes: OwnNotes) {
    this.notes = notes;
    this.leader?.setNotes(notes);
  }

  /** Where our pointer is (leader). */
  setCursor(cursor: LiveCursor) {
    this.leader?.setCursor(cursor);
  }

  /** The leader's pointer, for the map. */
  leaderCursor(): CursorView | null {
    return this.view.role === "following" ? (this.trail?.at(performance.now()) ?? null) : null;
  }

  /** Where the team is, for somebody looking around alone. `clock` is null while the leader's round loads. */
  leaderPlace(): { round: number; clock: string | null } | null {
    const { state, at } = this;
    if (!state) return null;
    const now = this.link.now();
    const { round } = useReplayPlayer.getState();
    if (round?.number === state.round && !state.loading) return { round: state.round, clock: clockAt(round, leaderTick(state, at, now, round)) };
    const seconds = leaderClock(state, at, now);
    return { round: state.round, clock: seconds == null ? null : fmtClock(seconds) };
  }

  /** The leader's open note and drawing, while we watch along. */
  leaderNotes(): LeaderNotes | null {
    const { state } = this;
    if (this.view.role !== "following" || !state) return null;
    const shapes = state.shapes ?? NO_SHAPES;
    return { round: state.round, note: state.note, drawing: state.drawing ?? shapes.length > 0, shapes };
  }

  // ── Events ───────────────────────────────────────────────

  private onEvent = (event: LiveEvent) => {
    switch (event.type) {
      case "hello":
        return this.onHello(event);
      case "state":
        if (event.cursor) this.onCursor(event.cursor);
        return this.onState(event.state, event.at, event.seq);
      case "cursor":
        return this.onCursor(event.cursor);
      case "members":
        return this.set({ members: event.members, leaderOnline: this.leaderHere(event.leaderOnline) });
      case "notes":
        return this.noteListeners.forEach((cb) => cb());
      case "down":
        return this.set({ down: true });
      case "end":
        return this.over();
      case "gone":
        this.link.close();
        this.over("gone");
    }
  };

  private onHello(e: Extract<LiveEvent, { type: "hello" }>) {
    this.conn = e.conn;
    if (!e.session) {
      this.set({ down: false });
      if (this.autoJoin && !this.waited) this.options.onNotice("waiting");
      this.waited = true;
      return this.over();
    }
    void loadTools().catch(() => {});
    const before = this.view.session;
    if (e.session.startedAt !== before?.startedAt) this.seq = 0;
    this.set({ session: e.session, members: e.members, leaderOnline: this.leaderHere(e.leaderOnline, before === null), team: e.team, down: false });
    void this.link.measureClock();
    if (e.state && (this.seq === 0 || e.seq >= this.seq)) {
      this.state = e.state;
      this.at = e.at;
      this.seq = e.seq;
      this.leaderListeners.forEach((cb) => cb());
    }
    if (before && this.isMine(before) && !this.isMine(e.session)) {
      this.options.onNotice("leads", e.session.leader.name);
      if (this.view.role === "leading") return this.stepDown();
    }
    const { role } = this.view;
    if (role === "leading") {
      void this.announce();
      this.leader?.resend();
    } else if (role === "none") this.resume();
    else {
      void this.announce();
      if (this.state) this.follower?.update(this.state, this.at);
    }
  }

  /** What to show: gone only when they don't come back at once. `first`: this tab just heard of the session. */
  private leaderHere(online: boolean, first = false): boolean {
    if (online) this.forgetVanished();
    else if (first || this.view.leaderOnline) {
      this.vanished ??= setTimeout(() => {
        this.vanished = null;
        this.set({ leaderOnline: false });
      }, LEADER_AWAY_MS);
    }
    return online || this.vanished !== null;
  }

  private forgetVanished() {
    if (this.vanished) clearTimeout(this.vanished);
    this.vanished = null;
  }

  private onCursor(cursor: LiveCursor) {
    if (this.view.role !== "following" || !this.trail) return;
    this.trail.push(cursor, performance.now());
    this.options.stage.invalidate();
  }

  private onState(state: LiveState, at: number, seq: number) {
    if (!isNewer(seq, this.seq)) return;
    this.seq = seq;
    this.at = at;
    this.state = { ...state, shapes: state.shapes ?? this.state?.shapes };
    if (this.view.role === "leading") return;
    this.follower?.update(this.state, at);
    this.leaderListeners.forEach((cb) => cb());
  }

  /** After a reload, or opened from an invitation. */
  private resume() {
    const memory = recall(this.options.matchId);
    // Somebody else may have taken over while we were away.
    if (memory?.mode === "lead" && this.view.session && this.isMine(this.view.session)) void this.takeLead(memory.key);
    else if (memory || this.autoJoin) this.follow();
    this.autoJoin = false;
  }

  private async takeLead(key: string) {
    const kit = await this.ready();
    if (!kit) return;
    const { follower } = kit;
    follower.stop();
    this.trail?.clear();
    // Go on from where the session is (a reload, another device, another person).
    const { state } = this;
    if (state) {
      follower.update(state, this.at);
      follower.start();
      await roundReady(state.round);
      follower.stop();
      if (!this.mounted) return;
    }
    this.leader?.stop();
    this.leader = new kit.Leader(key, this.options.stage, this.link, { onRefused: this.refused });
    this.set({ role: "leading" });
    void this.announce();
    this.leader.start(this.seq, this.notes);
    this.leader.hold(this.held);
  }

  private refused = (reason: Refusal) => {
    if (reason === "ended") return this.over();
    // Who took over comes with the next hello.
    if (reason === "taken") this.options.onNotice("taken");
    this.stepDown();
  };

  /** Somebody else leads now: watch along. */
  private stepDown() {
    forget(this.options.matchId);
    this.follow();
  }

  private over(notice: LiveNotice = "ended") {
    const was = this.view.role;
    this.forgetVanished();
    this.leader?.stop();
    this.leader = null;
    this.follower?.stop();
    this.trail?.clear();
    this.state = null;
    this.seq = 0;
    if (this.view.session) forget(this.options.matchId);
    if (this.view.session || was !== "none") this.set({ session: null, role: "none", members: [], leaderOnline: false, team: [] });
    this.options.stage.invalidate();
    const mine = this.ending;
    this.ending = false;
    if ((was !== "none" && !mine) || notice === "gone") this.options.onNotice(notice);
  }

  // ── Inside ───────────────────────────────────────────────

  private isMine = (session: LiveSession) => session.leader.userId === this.options.userId;

  /** The tools, or null when they didn't load (said so) or the page is gone. */
  private async ready() {
    try {
      const { Follower, Leader, CursorTrail } = await loadTools();
      if (!this.mounted) return null;
      this.follower ??= new Follower(this.options.matchId, this.options.stage, this.link.now);
      this.trail ??= new CursorTrail();
      return { Leader, follower: this.follower };
    } catch {
      if (this.mounted) this.options.onNotice("failed");
      return null;
    }
  }

  private async startFollowing() {
    const kit = await this.ready();
    if (this.view.role !== "following") return;
    if (!kit) return this.alone();
    if (this.state) kit.follower.update(this.state, this.at);
    kit.follower.start();
    this.options.stage.invalidate();
  }

  private announce(): Promise<PostResult> | null {
    const { role } = this.view;
    if (!this.conn || role === "none") return null;
    return this.link.presence({ conn: this.conn, mode: role === "leading" ? "lead" : role === "following" ? "follow" : "solo" });
  }

  /** The viewer reached for the controls or the camera. */
  private touched() {
    // The map pauses itself in a hidden tab: nobody touched anything.
    if (this.view.role === "following" && !this.follower?.applying && !document.hidden) this.alone();
  }

  /** Every control on the page goes through these actions of the store. */
  private watchControls(): () => void {
    const original = useReplayPlayer.getState();
    const wrapped = Object.fromEntries(
      CONTROLS.map((name) => {
        const action = original[name] as (...args: unknown[]) => unknown;
        return [
          name,
          (...args: unknown[]) => {
            this.touched();
            return action(...args);
          },
        ];
      })
    );
    useReplayPlayer.setState(wrapped);
    return () => useReplayPlayer.setState(Object.fromEntries(CONTROLS.map((name) => [name, original[name]])));
  }

  private set(patch: Partial<LiveView>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((cb) => cb());
  }
}

/** Resolves once `round` is loaded (or failed, or took too long). */
function roundReady(round: number): Promise<void> {
  const done = () => {
    const s = useReplayPlayer.getState();
    return s.roundNumber === round && (s.status === "ready" || s.status === "error");
  };
  if (done()) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(finish, 8_000);
    const stop = useReplayPlayer.subscribe(() => done() && finish());
  });
}
