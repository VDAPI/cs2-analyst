/**
 * One match's live session in this tab: who leads, whether we lead, follow or
 * look around alone, and the switches between them. No React; the components
 * read `getView()` through `subscribe`.
 */
import type { LiveEvent, LiveMember, LiveSession, LiveState } from "@/lib/replay/live";
import { isNewer } from "@/lib/replay/live-sync";
import type { NoteShape } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import type { Stage } from "../stage/stage-context";
import { LiveConnection, type LinkStatus, type PostResult } from "./connection";
import { Follower } from "./follower";
import { Leader } from "./leader";
import { forget, recall, remember } from "./memory";

export type LiveRole = "none" | "leading" | "following" | "solo";

export interface LiveView {
  session: LiveSession | null;
  role: LiveRole;
  members: LiveMember[];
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

export type LiveNotice = "ended" | "gone" | "taken" | "occupied" | "waiting" | "down" | "failed";

export interface ControllerOptions {
  matchId: string;
  stage: Stage;
  /** Opened from an invitation (?live=1): join as soon as there is a session. */
  autoJoin: boolean;
  onNotice: (notice: LiveNotice) => void;
}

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
/** What the viewer touches when they want to look around alone. */
const CONTROLS = ["seek", "seekBy", "play", "pause", "togglePlay", "setSpeed", "loadRound"] as const;

export class LiveController {
  private view: LiveView = EMPTY;
  private listeners = new Set<() => void>();
  private noteListeners = new Set<() => void>();
  private link: LiveConnection;
  private follower: Follower;
  private leader: Leader | null = null;
  private conn: string | null = null;
  private seq = 0;
  private state: LiveState | null = null;
  private at = 0;
  private autoJoin: boolean;
  private waited = false;
  private sketch: NoteShape[] = NO_SHAPES;
  private held = false;
  private stops: (() => void)[] = [];

  constructor(private readonly options: ControllerOptions) {
    this.autoJoin = options.autoJoin;
    this.link = new LiveConnection(`/api/matches/${options.matchId}/live`, {
      onEvent: this.onEvent,
      onStatus: (link) => this.set({ link }),
      announce: () => this.announce(),
    });
    this.follower = new Follower(options.matchId, options.stage, this.link.now);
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

  mount(): () => void {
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
      this.stops.forEach((f) => f());
      this.stops = [];
      this.leader?.stop();
      this.leader = null;
      this.follower.stop();
      this.link.close();
      this.view = EMPTY;
      this.conn = null;
      this.seq = 0;
    };
  }

  /** Start a session, or lead the one we lead already from this device. */
  async lead() {
    if (this.view.busy) return;
    this.set({ busy: true });
    const res = await this.link.post("", {});
    const key = (res.body as { key?: string } | null)?.key;
    if (res.ok && key) {
      remember(this.options.matchId, { mode: "lead", key });
      this.set({ fresh: !this.view.session });
      await this.takeLead(key);
    } else this.options.onNotice(res.status === 409 ? "occupied" : res.status === 503 ? "down" : "failed");
    this.set({ busy: false });
  }

  async end() {
    const res = await this.link.post("", null, "DELETE");
    if (!res.ok) this.options.onNotice("failed");
  }

  /** Join, or come back to the leader. */
  follow() {
    if (!this.view.session) return;
    this.leader?.stop();
    this.leader = null;
    remember(this.options.matchId, { mode: "follow" });
    this.set({ role: "following" });
    void this.announce();
    if (this.state) this.follower.update(this.state, this.at);
    this.follower.start();
    this.options.stage.invalidate();
  }

  alone() {
    if (this.view.role !== "following") return;
    this.follower.stop();
    this.set({ role: "solo" });
    void this.announce();
    this.options.stage.invalidate();
  }

  /** While we play something only for ourselves (a clip's loop) the team we lead sees a pause. */
  hold(on: boolean) {
    this.held = on;
    this.leader?.hold(on);
  }

  /** Our drawing in progress (leader). */
  setSketch(shapes: NoteShape[]) {
    this.sketch = shapes;
    this.leader?.setShapes(shapes);
  }

  /** The leader's drawing, for the map. */
  leaderShapes(): NoteShape[] {
    if (this.view.role !== "following" || !this.state) return NO_SHAPES;
    return this.state.round === useReplayPlayer.getState().round?.number ? (this.state.shapes ?? NO_SHAPES) : NO_SHAPES;
  }

  // ── Events ───────────────────────────────────────────────

  private onEvent = (event: LiveEvent) => {
    switch (event.type) {
      case "hello":
        return this.onHello(event);
      case "state":
        return this.onState(event.state, event.at, event.seq);
      case "members":
        return this.set({ members: event.members, leaderOnline: event.leaderOnline });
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
    if (e.session.startedAt !== this.view.session?.startedAt) this.seq = 0;
    this.set({ session: e.session, members: e.members, leaderOnline: e.leaderOnline, team: e.team, down: false });
    void this.link.measureClock();
    if (e.state && (this.seq === 0 || e.seq >= this.seq)) {
      this.state = e.state;
      this.at = e.at;
      this.seq = e.seq;
    }
    const { role } = this.view;
    if (role === "leading") {
      void this.announce();
      this.leader?.resend();
    } else if (role === "none") this.resume();
    else {
      void this.announce();
      if (this.state) this.follower.update(this.state, this.at);
    }
  }

  private onState(state: LiveState, at: number, seq: number) {
    if (!isNewer(seq, this.seq)) return;
    this.seq = seq;
    this.at = at;
    this.state = { ...state, shapes: state.shapes ?? this.state?.shapes };
    if (this.view.role === "leading") return;
    this.follower.update(this.state, at);
    if (state.shapes) this.options.stage.invalidate();
  }

  /** After a reload, or opened from an invitation. */
  private resume() {
    const memory = recall(this.options.matchId);
    if (memory?.mode === "lead") void this.takeLead(memory.key);
    else if (memory || this.autoJoin) this.follow();
    this.autoJoin = false;
  }

  private async takeLead(key: string) {
    this.follower.stop();
    // Go on from where the session is (a reload, another device).
    const { state } = this;
    if (state) {
      this.follower.update(state, this.at);
      this.follower.start();
      await roundReady(state.round);
      this.follower.stop();
    }
    this.leader?.stop();
    this.leader = new Leader(key, this.options.stage, this.link, { onRefused: this.refused });
    this.set({ role: "leading" });
    void this.announce();
    this.leader.start(this.seq, this.sketch);
    this.leader.hold(this.held);
  }

  private refused = (reason: "taken" | "ended") => {
    this.leader?.stop();
    this.leader = null;
    if (reason === "ended") return this.over();
    forget(this.options.matchId);
    this.options.onNotice("taken");
    this.follow();
  };

  private over(notice: LiveNotice = "ended") {
    const was = this.view.role;
    this.leader?.stop();
    this.leader = null;
    this.follower.stop();
    this.state = null;
    this.seq = 0;
    if (this.view.session) forget(this.options.matchId);
    if (this.view.session || was !== "none") this.set({ session: null, role: "none", members: [], leaderOnline: false, team: [] });
    this.options.stage.invalidate();
    if (was !== "none" || notice === "gone") this.options.onNotice(notice);
  }

  // ── Inside ───────────────────────────────────────────────

  private announce(): Promise<PostResult> | null {
    const { role } = this.view;
    if (!this.conn || role === "none") return null;
    return this.link.presence({ conn: this.conn, mode: role === "leading" ? "lead" : role === "following" ? "follow" : "solo" });
  }

  /** The viewer reached for the controls or the camera. */
  private touched() {
    // The map pauses itself in a hidden tab: nobody touched anything.
    if (this.view.role === "following" && !this.follower.applying && !document.hidden) this.alone();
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
