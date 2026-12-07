/*
 * Shared FACEIT peak ELO cache: pure logic (no Cloudflare APIs), so the repo
 * test (`npm run test:integrations`) can run it in Node.
 *
 * The Worker never calls FACEIT. Players' browsers (the CS2 Analyst extension
 * and the FACEIT Peak Elo extension) fetch a player's seasons from FACEIT
 * themselves and send the finished ones here; others read them instead of
 * spending FACEIT's 5-requests-per-30-s limit.
 *
 * Against fake peaks: only finished seasons are stored, values must be
 * plausible, and a submission becomes readable only after two different
 * senders (hashed IPs) sent exactly the same data. Until then it waits as a
 * candidate (at most MAX_CANDIDATES per player, 30 days). A player nobody
 * confirmed yet is still served from the best candidate, marked
 * `unconfirmed`, so old seasons show at once; extensions then check it against
 * FACEIT in the background and their submission confirms it (or a different
 * one wins).
 */

export const MAX_IDS = 10;
export const MAX_SEASONS = 60;
export const MAX_BODY_BYTES = 8 * 1024;
export const MAX_CANDIDATES = 3;
export const CONFIRMATIONS = 2;
export const CANDIDATE_TTL_S = 30 * 24 * 60 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isPlayerId(v) {
  return typeof v === "string" && UUID.test(v);
}

function int(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

/** ?ids=a,b,c → lower-case unique player ids, or null when any is malformed / too many. */
export function parseIds(param) {
  if (typeof param !== "string" || !param) return null;
  const ids = [...new Set(param.split(",").map((s) => s.trim().toLowerCase()))];
  if (ids.length === 0 || ids.length > MAX_IDS || !ids.every(isPlayerId)) return null;
  return ids;
}

/**
 * POST body → { playerId, upTo, seasons } with only finished seasons
 * (number < active), or { error }.
 * Body: { playerId, active, seasons: { "<number>": { peak, end, matches } } }
 */
export function validateSubmission(body) {
  if (!body || typeof body !== "object") return { error: "body" };
  const playerId = typeof body.playerId === "string" ? body.playerId.toLowerCase() : "";
  if (!isPlayerId(playerId)) return { error: "playerId" };
  if (!int(body.active, 2, 99)) return { error: "active" };
  const raw = body.seasons;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "seasons" };
  const keys = Object.keys(raw);
  if (keys.length > MAX_SEASONS) return { error: "seasons" };
  const seasons = {};
  for (const k of keys) {
    const num = Number(k);
    if (!int(num, 1, 99) || String(num) !== k) return { error: "season number" };
    if (num >= body.active) continue; // the running season changes every match: not stored
    const s = raw[k];
    if (!s || typeof s !== "object") return { error: "season" };
    const { peak, end, matches } = s;
    // FACEIT ELO starts at 100 and the very top is ~5,500; 10,000 leaves headroom.
    if (!int(peak, 1, 10000)) return { error: "peak" };
    if (end != null && (!int(end, 1, 10000) || end > peak)) return { error: "end" };
    if (matches != null && !int(matches, 0, 10000)) return { error: "matches" };
    seasons[num] = { peak, ...(end != null ? { end } : {}), ...(matches != null ? { matches } : {}) };
  }
  return { playerId, upTo: body.active - 1, seasons };
}

/**
 * Stable text of a submission: what two senders must agree on. Only the peaks
 * (end / matches are extras some clients don't send), so both extensions
 * confirm each other.
 */
export function fingerprint(sub) {
  const nums = Object.keys(sub.seasons).map(Number).sort((a, b) => a - b);
  return JSON.stringify([sub.upTo, nums.map((n) => [n, sub.seasons[n].peak])]);
}

/** Whether the stored entry already says everything the submission says. */
export function alreadyKnown(stored, sub) {
  if (!stored || stored.upTo < sub.upTo) return false;
  return Object.keys(sub.seasons).every((n) => stored.seasons[n] && stored.seasons[n].peak === sub.seasons[n].peak);
}

/**
 * One submission against the stored state.
 * stored: confirmed entry { upTo, seasons, ts } | null
 * candidates: [{ fp, voters: [hash], sub, ts }]
 * → { action: "known" | "pending" | "confirmed" | "full", stored?, candidates? }
 *   (stored/candidates present when they must be written)
 */
export function applySubmission(stored, candidates, sub, voter, now) {
  if (alreadyKnown(stored, sub)) return { action: "known" };
  const list = Array.isArray(candidates) ? candidates.filter((c) => c && now - c.ts < CANDIDATE_TTL_S * 1000) : [];
  const fp = fingerprint(sub);
  let c = list.find((x) => x.fp === fp);
  if (!c) {
    if (list.length >= MAX_CANDIDATES) return { action: "full" };
    c = { fp, voters: [], sub, ts: now };
    list.push(c);
  }
  if (!c.voters.includes(voter)) c.voters.push(voter);
  // Keep the richest copy (one with end / matches) of the agreed peaks.
  for (const n of Object.keys(sub.seasons)) {
    const have = c.sub.seasons[n];
    if (have && have.end == null && sub.seasons[n].end != null) c.sub.seasons[n] = sub.seasons[n];
  }
  if (c.voters.length >= CONFIRMATIONS) {
    // A newer full picture replaces the old one; seasons it lacks stay as confirmed before.
    const seasons = { ...(stored && stored.upTo <= c.sub.upTo ? stored.seasons : {}), ...c.sub.seasons };
    const next = stored && stored.upTo > c.sub.upTo ? stored : { upTo: c.sub.upTo, seasons, ts: now };
    return { action: "confirmed", stored: next, candidates: list.filter((x) => x !== c) };
  }
  return { action: "pending", candidates: list };
}

/**
 * The candidate to serve while a player has no confirmed entry: most voters,
 * then newest. → { upTo, seasons, ts, unconfirmed: true } | null
 */
export function bestCandidate(candidates, now) {
  const list = Array.isArray(candidates) ? candidates.filter((c) => c && c.sub && now - c.ts < CANDIDATE_TTL_S * 1000) : [];
  if (!list.length) return null;
  list.sort((a, b) => b.voters.length - a.voters.length || b.ts - a.ts);
  const c = list[0];
  return { upTo: c.sub.upTo, seasons: c.sub.seasons, ts: c.ts, unconfirmed: true };
}
