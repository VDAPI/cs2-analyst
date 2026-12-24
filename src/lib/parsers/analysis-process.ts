/**
 * Analyses run in their own process, not in the worker that takes the jobs.
 *
 * demoparser2 frees what it used, but glibc keeps those pages: after a few big
 * demos in a row one process held 3-4 GB while its live data was a few MB
 * (and the machine killed it). So a process that has grown past
 * MAX_KEPT_BYTES is replaced after its demo, and one with nothing to do ends.
 * A process the system kills takes only its own demo with it, which then gets
 * one more try in a fresh process.
 */
import { fork, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { StepTimings } from "./persist-demo";

export interface AnalysisArgs {
  uploadId: string;
  filePath: string;
}

export interface AnalysisResult {
  matchId: string;
  replayStored: boolean;
  timings: StepTimings;
}

export type AnalysisMessage =
  | { type: "progress"; pct: number }
  /** The Match row exists from here on: to be removed if the process dies. */
  | { type: "match"; matchId: string }
  | { type: "done"; result: AnalysisResult; rss: number }
  | { type: "failed"; message: string; rss: number };

/** A process holding more than this after a demo is not used for another one. */
export const MAX_KEPT_BYTES = 1024 ** 3;
const IDLE_MS = 30_000;
const TRIES = 2;

/** The process ended before it answered. The text maps to the "interrupted" failure reason. */
export class AnalysisProcessDied extends Error {
  constructor(
    how: string,
    /** Left behind half-written. */
    readonly matchId: string | null
  ) {
    super(`Analysis interrupted: its process ended (${how})`);
  }
}

type Child = Pick<ChildProcess, "send" | "on" | "off" | "disconnect" | "connected">;

export interface AnalysisRunner {
  run(args: AnalysisArgs, onProgress?: (pct: number) => void | Promise<void>): Promise<AnalysisResult>;
  /** Ends the processes that are waiting for work. */
  close(): void;
}

export function createAnalysisRunner({
  start = () => fork(join(process.cwd(), "workers", "analysis.child.ts")) as Child,
  maxKeptBytes = MAX_KEPT_BYTES,
  idleMs = IDLE_MS,
} = {}): AnalysisRunner {
  const idle = new Map<Child, NodeJS.Timeout>();

  const end = (child: Child) => {
    clearTimeout(idle.get(child));
    idle.delete(child);
    // The child exits when its channel closes.
    if (child.connected) child.disconnect();
  };

  const take = (): Child => {
    for (const [child, timer] of idle) {
      clearTimeout(timer);
      idle.delete(child);
      if (child.connected) return child;
    }
    const child = start();
    // Without a listener a failed fork would take the worker down; the waiting
    // run() hears about it through its own.
    child.on("error", () => {});
    child.on("exit", () => {
      clearTimeout(idle.get(child));
      idle.delete(child);
    });
    return child;
  };

  return {
    run(args, onProgress) {
      const child = take();
      return new Promise((resolve, reject) => {
        let matchId: string | null = null;
        const settle = (rss: number) => {
          child.off("message", onMessage);
          child.off("exit", onExit);
          child.off("error", onError);
          if (rss > maxKeptBytes) end(child);
          else if (child.connected) idle.set(child, setTimeout(() => end(child), idleMs).unref());
        };
        const onMessage = (raw: unknown) => {
          const msg = raw as AnalysisMessage;
          if (msg.type === "progress") void Promise.resolve(onProgress?.(msg.pct)).catch(() => {});
          else if (msg.type === "match") matchId = msg.matchId;
          else {
            settle(msg.rss);
            if (msg.type === "done") resolve(msg.result);
            else reject(new Error(msg.message));
          }
        };
        const died = (how: string) => {
          settle(Infinity);
          reject(new AnalysisProcessDied(how, matchId));
        };
        const onExit = (code: number | null, signal: NodeJS.Signals | null) => died(signal ?? `code ${code}`);
        const onError = (err: Error) => died(err.message);
        child.on("message", onMessage);
        child.on("exit", onExit);
        child.on("error", onError);
        child.send(args);
      });
    },
    close() {
      for (const child of [...idle.keys()]) end(child);
    },
  };
}

/**
 * parseAndPersistDemo in a process of its own. A process that dies half way
 * leaves no Match behind, and the upload ends FAILED after the second time.
 */
export async function analyseInOwnProcess(
  prisma: PrismaClient,
  runner: AnalysisRunner,
  args: AnalysisArgs,
  onProgress?: (pct: number) => void | Promise<void>
): Promise<AnalysisResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runner.run(args, onProgress);
    } catch (err) {
      if (!(err instanceof AnalysisProcessDied)) throw err;
      console.error(`[analysis] uploadId=${args.uploadId} attempt ${attempt}/${TRIES}: ${err.message}`);
      if (err.matchId) await prisma.match.deleteMany({ where: { id: err.matchId, upload: { is: null } } });
      if (attempt < TRIES) continue;
      await prisma.demoUpload.updateMany({
        where: { id: args.uploadId, status: { not: "COMPLETED" } },
        data: { status: "FAILED", error: err.message },
      });
      throw err;
    }
  }
}
