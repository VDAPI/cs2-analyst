/**
 * One viewer's server-sent event stream: a hello with everything, then the
 * events of the match, checks every few seconds, cleanup when they leave.
 */
import type { PrismaClient } from "@prisma/client";
import { getLiveAccess, teamAccounts, type LiveAccess } from "./access";
import { liveHub } from "./hub";
import { PING_MS, STREAM_TICK_MS, liveKeys } from "./rules";
import {
  keepAlive,
  leaveSession,
  readSnapshot,
  releaseStream,
  renewStream,
  sessionExists,
  type LiveSnapshot,
} from "./session";
import type { LiveEvent } from "@/lib/replay/live";

/** A viewer this many messages behind has a dead connection: let them reconnect. */
const MAX_BACKLOG = 200;

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: no gzip, which would hold events back.
  "Cache-Control": "no-cache, no-store, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

export interface StreamOptions {
  prisma: PrismaClient;
  matchId: string;
  access: LiveAccess;
  conn: string;
  signal: AbortSignal;
}

export function liveStream({ prisma, matchId, access, conn, signal }: StreamOptions): ReadableStream<Uint8Array> {
  const keys = liveKeys(matchId, access.team.id);
  const encoder = new TextEncoder();
  let close: () => void = () => {};

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let unlisten: (() => void) | null = null;
      let timer: ReturnType<typeof setInterval> | null = null;
      let inSession = false;
      let lastPing = Date.now();

      close = () => {
        if (!open) return;
        open = false;
        if (timer) clearInterval(timer);
        unlisten?.();
        signal.removeEventListener("abort", close);
        void leaveSession(keys, access.userId, conn).catch(() => {});
        void releaseStream(access.userId, conn).catch(() => {});
        try {
          controller.close();
        } catch {
          // The browser already closed it.
        }
      };
      const write = (text: string) => {
        if (!open) return;
        if ((controller.desiredSize ?? 0) < -MAX_BACKLOG) return close();
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          close();
        }
      };
      const send = (event: LiveEvent) => {
        if (event.type === "end") inSession = false;
        write(`data: ${JSON.stringify(event)}\n\n`);
      };
      const hello = async (snapshot: LiveSnapshot) => {
        inSession = snapshot.session != null;
        const team = inSession ? await teamAccounts(prisma, access.team.id, matchId) : [];
        send({ type: "hello", conn, now: Date.now(), ...snapshot, team });
      };

      if (signal.aborted) return close();
      signal.addEventListener("abort", close);
      write("retry: 2000\n\n");

      const stop = await liveHub().listen(keys, {
        onEvent: send,
        onSnapshot: (s) => void hello(s).catch(() => send({ type: "down" })),
      });
      if (!open) return stop();
      unlisten = stop;
      await readSnapshot(keys).then(hello).catch(() => send({ type: "down" }));

      const check = async () => {
        const current = await getLiveAccess(prisma, access.userId, matchId).catch(() => undefined);
        // undefined = the database didn't answer: no reason to throw them out.
        if (current === null || (current && current.team.id !== access.team.id)) {
          send({ type: "gone" });
          return close();
        }
        await renewStream(access.userId, conn);
        await keepAlive(keys, access.userId, conn);
        // The leader vanished and the session expired: nobody announces that.
        if (inSession && !(await sessionExists(keys))) send({ type: "end" });
      };
      timer = setInterval(() => {
        if (Date.now() - lastPing >= PING_MS - STREAM_TICK_MS / 2) {
          lastPing = Date.now();
          write(": ping\n\n");
        }
        void check().catch(() => {});
      }, STREAM_TICK_MS);
    },
    cancel() {
      close();
    },
  });
}
