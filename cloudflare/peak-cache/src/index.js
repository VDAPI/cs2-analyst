/*
 * Shared FACEIT peak ELO cache (Cloudflare Worker + KV). Logic in logic.js.
 *
 *   GET  /v1/peaks?ids=<id>,<id>…   → { players: { <id>: { upTo, seasons: { "<n>": { peak, end, matches } }, ts, unconfirmed? } } }
 *        (unconfirmed = only one sender so far; extensions show it and re-check it against FACEIT)
 *   POST /v1/peaks  { playerId, active, seasons }  → { status: "known" | "pending" | "confirmed" | "full" }
 *
 * Only pages on www.faceit.com may call it (CORS), writes are rate-limited
 * per sender, and raw IPs are never stored (salted SHA-256, first 16 hex).
 */
import { MAX_BODY_BYTES, CANDIDATE_TTL_S, parseIds, validateSubmission, applySubmission, bestCandidate } from "./logic.js";

const ALLOWED_ORIGINS = new Set(["https://www.faceit.com"]);

function cors(request) {
  const origin = request.headers.get("Origin") || "";
  const h = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function json(request, status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(request), ...extra },
  });
}

async function voterHash(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const data = new TextEncoder().encode(`${env.SALT || "cs2a-peak-cache"}:${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function allowed(limiter, key) {
  if (!limiter) return true; // binding not configured (local dev)
  const { success } = await limiter.limit({ key });
  return success;
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
    if (url.pathname === "/" || url.pathname === "/health") return json(request, 200, { ok: true });
    if (url.pathname !== "/v1/peaks") return json(request, 404, { error: "not found" });

    const voter = await voterHash(request, env);

    if (request.method === "GET") {
      if (!(await allowed(env.READ_LIMIT, voter))) return json(request, 429, { error: "rate limited" }, { "Retry-After": "60" });
      const ids = parseIds(url.searchParams.get("ids"));
      if (!ids) return json(request, 400, { error: "ids" });
      const values = await Promise.all(ids.map((id) => env.PEAKS.get(`p:${id}`, "json")));
      const players = {};
      ids.forEach((id, i) => {
        if (values[i]) players[id] = values[i];
      });
      const missing = ids.filter((id) => !players[id]);
      const pending = await Promise.all(missing.map((id) => env.PEAKS.get(`c:${id}`, "json")));
      const now = Date.now();
      missing.forEach((id, i) => {
        const best = bestCandidate(pending[i], now);
        if (best) players[id] = best;
      });
      // Short browser cache: an unconfirmed entry may be confirmed a minute later.
      return json(request, 200, { players }, { "Cache-Control": `public, max-age=${missing.length ? 60 : 300}` });
    }

    if (request.method === "POST") {
      if (!(await allowed(env.WRITE_LIMIT, voter))) return json(request, 429, { error: "rate limited" }, { "Retry-After": "60" });
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return json(request, 413, { error: "too large" });
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return json(request, 400, { error: "json" });
      }
      const sub = validateSubmission(body);
      if (sub.error) return json(request, 400, { error: sub.error });
      if (Object.keys(sub.seasons).length === 0) return json(request, 200, { status: "known" });
      const [stored, candidates] = await Promise.all([env.PEAKS.get(`p:${sub.playerId}`, "json"), env.PEAKS.get(`c:${sub.playerId}`, "json")]);
      const result = applySubmission(stored, candidates, sub, voter, Date.now());
      const writes = [];
      if (result.stored) writes.push(env.PEAKS.put(`p:${sub.playerId}`, JSON.stringify(result.stored)));
      if (result.candidates) {
        writes.push(
          result.candidates.length
            ? env.PEAKS.put(`c:${sub.playerId}`, JSON.stringify(result.candidates), { expirationTtl: CANDIDATE_TTL_S })
            : env.PEAKS.delete(`c:${sub.playerId}`),
        );
      }
      await Promise.all(writes);
      return json(request, 200, { status: result.action });
    }

    return json(request, 405, { error: "method" });
  },
};

export default worker;
