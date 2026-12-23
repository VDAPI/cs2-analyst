/**
 * Saves a board by itself, one request at a time. Changes made while a save is
 * on its way wait for it and go out next, on top of what it stored, so two
 * saves can never race and "saved" is only said when nothing is left to send.
 * Plain class without React, covered by scripts/team-tests/tactics.ts.
 */
export type SaveState = "saved" | "saving" | "error" | "conflict" | "gone";

export type SendResult<D> = { kind: "ok"; updatedAt: string } | { kind: "conflict"; theirs: D | null; updatedAt: string } | { kind: "gone" } | { kind: "error" };

interface SaverOptions<D> {
  base: string;
  send: (doc: D, base: string) => Promise<SendResult<D>>;
  onState: (state: SaveState) => void;
  /** Quiet time after a change, least time between saves, wait after a failure (ms). */
  idle?: number;
  gap?: number;
  retry?: number;
}

export class BoardSaver<D> {
  state: SaveState = "saved";
  /** The version somebody else stored, while in conflict. */
  theirs: { doc: D | null; updatedAt: string } | null = null;
  private pending: { doc: D } | null = null;
  private sending = false;
  private base: string;
  private lastSave = -Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly wait: { idle: number; gap: number; retry: number };

  constructor(private readonly opts: SaverOptions<D>) {
    this.base = opts.base;
    // The write limit is 120 per 10 minutes and person: at most one save every 6 s.
    this.wait = { idle: opts.idle ?? 1200, gap: opts.gap ?? 6000, retry: opts.retry ?? 15_000 };
  }

  change(doc: D) {
    this.pending = { doc };
    if (this.state === "conflict" || this.state === "gone") return;
    this.set("saving");
    this.plan(Math.max(this.wait.idle, this.lastSave + this.wait.gap - Date.now()));
  }

  /** Save now: leaving the screen, Ctrl+S, "try again". */
  flush() {
    if (this.state !== "conflict" && this.state !== "gone") this.plan(0);
  }

  /** The other version was taken over: go on from it. */
  accept(updatedAt: string) {
    clearTimeout(this.timer);
    this.pending = null;
    this.theirs = null;
    this.base = updatedAt;
    this.set("saved");
  }

  private plan(ms: number) {
    clearTimeout(this.timer);
    if (this.sending || !this.pending) return;
    if (ms <= 0) void this.run();
    else this.timer = setTimeout(() => void this.run(), ms);
  }

  private async run() {
    const next = this.pending;
    if (!next || this.sending) return;
    this.pending = null;
    this.sending = true;
    this.lastSave = Date.now();
    this.set("saving");
    const res = await this.opts.send(next.doc, this.base).catch((): SendResult<D> => ({ kind: "error" }));
    this.sending = false;
    if (res.kind === "ok") {
      this.base = res.updatedAt;
      if (!this.pending) return this.set("saved");
      return this.plan(this.wait.idle);
    }
    // Not stored: keep it, unless something newer is already waiting.
    this.pending ??= next;
    if (res.kind === "conflict") this.theirs = { doc: res.theirs, updatedAt: res.updatedAt };
    this.set(res.kind);
    if (res.kind === "error") this.plan(this.wait.retry);
  }

  private set(state: SaveState) {
    if (state === this.state) return;
    this.state = state;
    this.opts.onState(state);
  }
}
