/**
 * The browser's end of the live stream: opens it, notices when it has gone
 * quiet, opens it again, and keeps the server clock. No React.
 */
import { LEADER_BEAT_MS, type LiveEvent, type LivePresencePost, type LiveTiming } from "@/lib/replay/live";
import { MAX_SAMPLES, bestOffset, clockSample, type ClockSample } from "@/lib/replay/live-sync";

/** Quiet for this long inside a session (the leader beats more often) = ask the server. */
const QUIET_MS = 2.5 * LEADER_BEAT_MS;
/** The answer to that question arrives on the stream; if not, the stream is dead. */
const PROBE_MS = 3_000;
const CLOCK_MS = 15_000;
const RETRY_MS = [500, 1_000, 2_000, 4_000, 8_000];
const REQUEST_TIMEOUT_MS = 6_000;

export type LinkStatus = "closed" | "connecting" | "open" | "lost";

export interface PostResult {
  ok: boolean;
  /** 0 = the network failed. */
  status: number;
  body: unknown;
}

export interface ConnectionHandlers {
  onEvent: (event: LiveEvent) => void;
  onStatus: (status: LinkStatus) => void;
  /** Asks the server to answer on the stream (repeats the presence). */
  announce: () => Promise<PostResult> | null;
}

export class LiveConnection {
  private source: EventSource | null = null;
  private status: LinkStatus = "closed";
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pulse: ReturnType<typeof setInterval> | null = null;
  private lastEvent = 0;
  private probing = false;
  private lastClock = 0;
  private samples: ClockSample[] = [];
  /** Until the first measurement: the hello's own time, late by the way here. */
  private roughOffset = 0;

  constructor(
    private readonly base: string,
    private readonly handlers: ConnectionHandlers
  ) {}

  /** The server's clock, ms. */
  now = (): number => Date.now() + (bestOffset(this.samples) ?? this.roughOffset);

  open() {
    if (this.source || this.retry) return;
    this.connect();
    this.pulse ??= setInterval(this.check, 1_000);
    window.addEventListener("online", this.reconnect);
    window.addEventListener("offline", this.lost);
  }

  close() {
    this.drop();
    if (this.pulse) clearInterval(this.pulse);
    this.pulse = null;
    window.removeEventListener("online", this.reconnect);
    window.removeEventListener("offline", this.lost);
    this.setStatus("closed");
  }

  async post(path: "" | "/state" | "/presence", body: unknown, method: "POST" | "DELETE" = "POST"): Promise<PostResult> {
    const sent = Date.now();
    try {
      const res = await fetch(this.base + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const got = Date.now();
      const data: unknown = await res.json().catch(() => null);
      if (res.ok && isTiming(data)) this.addSample(clockSample(sent, data, got));
      return { ok: res.ok, status: res.status, body: data };
    } catch {
      return { ok: false, status: 0, body: null };
    }
  }

  presence(body: LivePresencePost): Promise<PostResult> {
    return this.post("/presence", body);
  }

  /** A few quick questions: the first answer is often slow. */
  async measureClock(times = 4) {
    this.lastClock = Date.now();
    for (let i = 0; i < times; i++) if (!(await this.presence({})).ok) return;
  }

  // ── Inside ───────────────────────────────────────────────

  private connect() {
    this.retry = null;
    if (this.status !== "lost") this.setStatus("connecting");
    const source = new EventSource(this.base);
    this.source = source;
    source.onmessage = (e: MessageEvent<string>) => {
      this.lastEvent = Date.now();
      this.probing = false;
      const event = JSON.parse(e.data) as LiveEvent;
      if (event.type === "hello") {
        this.attempt = 0;
        this.roughOffset = event.now - Date.now();
        this.samples = [];
        this.setStatus("open");
      }
      this.handlers.onEvent(event);
    };
    // The browser would retry by itself, but gives up after some errors.
    source.onerror = () => {
      this.setStatus("lost");
      this.drop();
      this.schedule();
    };
  }

  private drop() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.source?.close();
    this.source = null;
    this.probing = false;
  }

  private schedule() {
    const wait = RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)];
    this.retry = setTimeout(() => this.connect(), wait * (0.8 + Math.random() * 0.4));
  }

  private reconnect = () => {
    this.attempt = 0;
    this.drop();
    this.connect();
  };

  private lost = () => {
    this.setStatus("lost");
    this.drop();
    this.schedule();
  };

  private setStatus(status: LinkStatus) {
    if (this.status === status) return;
    this.status = status;
    this.handlers.onStatus(status);
  }

  /** Once a second: a stream can die without an error (a phone changing networks). */
  private check = () => {
    if (this.status !== "open" || document.hidden) return;
    const now = Date.now();
    if (now - this.lastClock > CLOCK_MS) void this.measureClock(1);
    if (this.probing || now - this.lastEvent < QUIET_MS) return;
    const asked = this.handlers.announce();
    if (!asked) return;
    this.probing = true;
    const source = this.source;
    void asked.then(() =>
      setTimeout(() => {
        if (this.probing && this.source === source) {
          this.setStatus("lost");
          this.reconnect();
        }
        this.probing = false;
      }, PROBE_MS)
    );
  };

  private addSample(sample: ClockSample) {
    this.samples = [...this.samples, sample].slice(-MAX_SAMPLES);
  }
}

function isTiming(v: unknown): v is LiveTiming {
  return typeof v === "object" && v !== null && "received" in v && "sent" in v;
}
