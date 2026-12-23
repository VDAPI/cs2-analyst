/**
 * Node cuts every request that takes longer than 5 minutes to arrive, which a
 * 400 MB demo does on a connection slower than ~12 Mb/s. `next start` has no
 * setting for it, so the limit is raised on the server the first time it gets
 * a request. The limit for the headers (a minute) stays.
 */
import { subscribe } from "node:diagnostics_channel";
import type { Server } from "node:http";

const REQUEST_TIMEOUT_MS = 60 * 60 * 1000;

export function allowSlowUploads(): void {
  subscribe("http.server.request.start", (message) => {
    const { server } = message as { server: Server };
    if (server.requestTimeout > 0 && server.requestTimeout < REQUEST_TIMEOUT_MS) server.requestTimeout = REQUEST_TIMEOUT_MS;
  });
}
