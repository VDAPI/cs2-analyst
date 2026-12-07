/*
 * CS2 Analyst extension: pure helpers for the peak ELO of every FACEIT CS2
 * season, shown in the match room (`elo.js` content script). No DOM, no
 * chrome.* — the repo test (`npm run test:integrations`) runs it in a sandbox.
 *
 * Sources (FACEIT's own web API on www.faceit.com, the same calls the FACEIT
 * site makes; checked 2026-12-07):
 *  - SEASONS_URL: every CS2 matchmaking season (number, from, to, active).
 *    Limit "general-authenticated" 10 / 20 s, CDN-cached 5 min.
 *  - playerSeasonsUrl: one player's seasons (elo_start, elo_end, elo_highest,
 *    matches). Limit "unauthenticated-ip-limit" 5 / 30 s per IP, so it is the
 *    slow call: finished seasons never change and are cached for good.
 *  - historyUrl: per-match ELO after each match (newest first, size 30 or 100,
 *    at most 3 pages). Limit "anonymous-ddos-protection" 350 / s, so the
 *    current season's peak comes from here at once. Other sizes and from/to
 *    are refused by FACEIT's firewall (403), so only those forms are used.
 *  - matchUrl: the room (both rosters with player id, nickname, ELO).
 *  - optional shared cache (cloudflare/peak-cache, address in the settings):
 *    finished seasons other players' browsers already fetched; read before
 *    the slow call, and what we fetch ourselves is sent there.
 *  - nicknameUrl: player id by nickname, a fallback when the seasons call
 *    doesn't know the room's id.
 */
(function (root) {
  "use strict";

  var ORIGIN = "https://www.faceit.com";
  var SEASONS_URL = ORIGIN + "/api/statistics/v1/cs2/seasons";
  var HISTORY_PAGE_SIZE = 100;
  var HISTORY_MAX_PAGES = 3; // FACEIT refuses an offset above 200
  var CACHE_VERSION = 1;
  /** Season list: re-read after this long (a new season appears in it ahead of time). */
  var SEASON_LIST_TTL_MS = 6 * 60 * 60 * 1000;
  /** The current season's peak from the match history. */
  var CURRENT_TTL_MS = 5 * 60 * 1000;
  /** A player with no CS2 seasons at all (new account): asked again after a day. */
  var EMPTY_TTL_MS = 24 * 60 * 60 * 1000;
  var MIN_GAP_MS = 250;
  var MAX_COOLDOWN_MS = 60 * 1000;

  function playerSeasonsUrl(playerId) {
    return ORIGIN + "/api/statistics/v1/cs2/players/" + encodeURIComponent(playerId) + "/seasons";
  }

  function historyUrl(playerId, page) {
    return ORIGIN + "/api/stats/v1/stats/time/users/" + encodeURIComponent(playerId) + "/games/cs2?page=" + page + "&size=" + HISTORY_PAGE_SIZE;
  }

  function nicknameUrl(nickname) {
    return ORIGIN + "/api/users/v1/nicknames/" + encodeURIComponent(nickname);
  }

  /** /users/v1/nicknames payload → the player's id, or null. */
  function userIdOf(json) {
    var p = json && json.payload;
    var id = p && (typeof p.id === "string" ? p.id : typeof p.guid === "string" ? p.guid : null);
    return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
  }

  function matchUrl(matchId) {
    return ORIGIN + "/api/match/v2/match/" + encodeURIComponent(matchId);
  }

  function num(v) {
    var n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && isFinite(n) ? n : null;
  }

  function elo(v) {
    var n = num(v);
    return n != null && n > 0 ? Math.round(n) : null;
  }

  function time(v) {
    if (typeof v !== "string") return null;
    var t = Date.parse(v);
    return isFinite(t) ? t : null;
  }

  /** /cs2/seasons payload → [{ id, number, from, to, active }] oldest first, or null. */
  function parseSeasonList(json) {
    var list = json && json.payload && json.payload.cs2 && json.payload.cs2.seasons;
    if (!Array.isArray(list)) return null;
    var out = [];
    list.forEach(function (s) {
      if (!s || typeof s.seasonId !== "string" || num(s.number) == null) return;
      out.push({ id: s.seasonId, number: num(s.number), from: time(s.from), to: time(s.to), active: s.active === true });
    });
    out.sort(function (a, b) {
      return a.number - b.number;
    });
    return out;
  }

  /** The season running at `now`: the one marked active, else the one whose dates hold `now`. */
  function currentSeason(seasons, now) {
    var active = null;
    var byDate = null;
    (seasons || []).forEach(function (s) {
      if (s.active) active = s;
      if (s.from != null && s.from <= now && (s.to == null || now < s.to)) byDate = s;
    });
    return active || byDate;
  }

  /** /players/<id>/seasons payload → { <seasonId>: { matches, start, end, peak, calibrating } }, or null. */
  function parsePlayerSeasons(json) {
    var list = json && json.payload && json.payload.cs2 && json.payload.cs2.seasons;
    if (!Array.isArray(list)) return null;
    var out = {};
    list.forEach(function (s) {
      if (!s || typeof s.season_id !== "string") return;
      out[s.season_id] = {
        matches: num(s.matches) || 0,
        start: elo(s.elo_start),
        end: elo(s.elo_end),
        peak: elo(s.elo_highest),
        calibrating: s.is_calibrating === true,
      };
    });
    return out;
  }

  /**
   * Match history pages (ELO after each match, newest first) → the peak since
   * `from`. `complete` is false when the history ran out of pages before
   * reaching the season start (then the peak is "at least").
   */
  function historyPeak(pages, from) {
    var peak = null;
    var matches = 0;
    var reachedStart = false;
    var lastPageFull = false;
    (pages || []).forEach(function (page) {
      if (!Array.isArray(page)) return;
      lastPageFull = page.length >= HISTORY_PAGE_SIZE;
      page.forEach(function (m) {
        var date = num(m && m.date);
        if (date == null) return;
        if (from != null && date < from) {
          reachedStart = true;
          return;
        }
        if (m.gameMode && m.gameMode !== "5v5") return;
        var e = elo(m.elo);
        if (e == null) return;
        matches += 1;
        if (peak == null || e > peak) peak = e;
      });
    });
    return { peak: peak, matches: matches, complete: reachedStart || !lastPageFull };
  }

  /** Whether another history page is needed: the last page was full and still inside the season. */
  function needsMoreHistory(page, from, pagesSoFar) {
    if (pagesSoFar >= HISTORY_MAX_PAGES || !Array.isArray(page) || page.length < HISTORY_PAGE_SIZE) return false;
    var last = num(page[page.length - 1] && page[page.length - 1].date);
    return last != null && (from == null || last >= from);
  }

  /** Whether the cached seasons hold every finished season the player could have played (so the slow call is skipped). */
  function pastSeasonsCached(entry, seasons, now) {
    if (!entry || entry.v !== CACHE_VERSION || !entry.seasons) return false;
    // Taken from the shared cache before anyone confirmed it: check FACEIT again.
    if (entry.unconfirmed) return false;
    if (entry.empty) return now - (entry.ts || 0) < EMPTY_TTL_MS;
    var cur = currentSeason(seasons, now);
    // Fetched during a season that has since ended: its final numbers aren't in.
    if (cur && entry.currentId && entry.currentId !== cur.id) return false;
    return true;
  }

  /**
   * Everything the room shows for one player.
   * seasons: parseSeasonList; perSeason: parsePlayerSeasons (may be null while loading);
   * live: historyPeak of the current season (may be null); roomElo: ELO in the room.
   * → { rows: [{ number, peak, end, matches, current, approx }] newest first,
   *     current, best: { number, peak } | null }
   */
  function summarize(seasons, perSeason, live, roomElo, now) {
    var cur = currentSeason(seasons, now);
    var rows = [];
    (seasons || []).forEach(function (s) {
      var isCur = !!cur && s.id === cur.id;
      var p = perSeason && perSeason[s.id];
      var peak = p ? p.peak : null;
      var end = p ? p.end : null;
      var matches = p ? p.matches : 0;
      var approx = false;
      if (isCur) {
        var candidates = [peak, live && live.peak, elo(roomElo)].filter(function (v) {
          return v != null;
        });
        peak = candidates.length ? Math.max.apply(null, candidates) : null;
        if (live && live.matches > matches) matches = live.matches;
        approx = !p && !!live && !live.complete;
        end = elo(roomElo) || end;
      }
      if (peak == null && !isCur) return;
      if (!isCur && s.from != null && s.from > now) return; // announced, not started
      rows.push({ number: s.number, peak: peak, end: end, matches: matches, current: isCur, approx: approx });
    });
    rows.sort(function (a, b) {
      return b.number - a.number;
    });
    var best = null;
    rows.forEach(function (r) {
      if (r.peak != null && (best == null || r.peak > best.peak)) best = { number: r.number, peak: r.peak };
    });
    var current = null;
    rows.forEach(function (r) {
      if (r.current) current = r;
    });
    return { rows: rows, current: current, best: best };
  }

  /** Room payload → [{ team, players: [{ id, nickname, elo }] }]. */
  function parseRoom(json) {
    var teams = json && json.payload && json.payload.teams;
    if (!teams || typeof teams !== "object") return [];
    return ["faction1", "faction2"]
      .filter(function (k) {
        return teams[k];
      })
      .map(function (k) {
        var t = teams[k];
        var roster = Array.isArray(t.roster) ? t.roster : [];
        return {
          team: typeof t.name === "string" ? t.name : k,
          players: roster
            .filter(function (p) {
              return p && typeof p.id === "string" && typeof p.nickname === "string";
            })
            .map(function (p) {
              return { id: p.id, nickname: p.nickname, elo: elo(p.elo) };
            }),
        };
      });
  }

  /**
   * How long to wait before the next request under the same FACEIT limit,
   * from a response's headers (get(name) → string|null) and status.
   * RateLimit-Remaining 0 or a 429/503 → wait for the window (Retry-After or
   * RateLimit-Reset, capped); otherwise the small gap.
   */
  function nextDelayMs(status, get) {
    var retryable = status === 429 || status === 503;
    var remaining = num(get("ratelimit-remaining"));
    if (!retryable && remaining != null && remaining > 20) return 0;
    if (!retryable && (remaining == null || remaining > 0)) return MIN_GAP_MS;
    var after = num(get("retry-after"));
    if (retryable && after != null) return Math.max(0, after * 1000);
    var reset = num(get("ratelimit-reset"));
    if (reset == null) return 5000;
    return Math.min(Math.max(reset, 0) * 1000 + 200, MAX_COOLDOWN_MS);
  }

  // ─── shared peak cache (cloudflare/peak-cache) ─────────────
  /** The project's own Worker, used when the settings field is empty ("off" disables the cache). */
  var DEFAULT_SHARED_URL = "https://cs2a-peak-cache.cs2a-peak-cache.workers.dev";

  /** The setting → the cache address to use, or null (off / invalid). */
  function sharedUrlFor(setting) {
    var v = typeof setting === "string" ? setting.trim() : "";
    if (!v) return DEFAULT_SHARED_URL;
    if (v.toLowerCase() === "off") return null;
    return normalizeSharedUrl(v);
  }

  /** The shared cache address the player typed → "https host[/path]" (http for localhost) without a trailing slash, or null (off). */
  function normalizeSharedUrl(input) {
    if (typeof input !== "string" || !input.trim()) return null;
    var url;
    try {
      url = new URL(input.trim());
    } catch {
      return null;
    }
    var local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return (url.origin + url.pathname).replace(/\/+$/, "");
  }

  function sharedReadUrl(base, ids) {
    return base + "/v1/peaks?ids=" + ids.map(encodeURIComponent).join(",");
  }

  function sharedWriteUrl(base) {
    return base + "/v1/peaks";
  }

  /**
   * A shared entry { upTo, seasons: { "<n>": { peak, end, matches } } } → perSeason
   * keyed by season id (like parsePlayerSeasons), or null when it is older
   * than the last finished season (a season ended since it was stored).
   */
  function sharedToPerSeason(entry, seasons, now) {
    var cur = currentSeason(seasons, now);
    if (!entry || !entry.seasons || typeof entry.upTo !== "number" || !cur) return null;
    if (entry.upTo < cur.number - 1) return null;
    var out = {};
    (seasons || []).forEach(function (s) {
      var v = entry.seasons[String(s.number)];
      if (!v || s.number >= cur.number) return;
      var peak = elo(v.peak);
      if (peak == null) return;
      out[s.id] = { matches: num(v.matches) || 0, start: null, end: elo(v.end), peak: peak, calibrating: false };
    });
    return out;
  }

  /** What we send after fetching a player from FACEIT ourselves: finished seasons only. */
  function sharedSubmission(playerId, perSeason, seasons, now) {
    var cur = currentSeason(seasons, now);
    if (!cur || !perSeason) return null;
    var out = {};
    (seasons || []).forEach(function (s) {
      var p = perSeason[s.id];
      if (!p || s.number >= cur.number || p.peak == null) return;
      var row = { peak: p.peak };
      if (p.end != null && p.end <= p.peak) row.end = p.end;
      if (p.matches) row.matches = p.matches;
      out[String(s.number)] = row;
    });
    return { playerId: playerId, active: cur.number, seasons: out };
  }

  function cacheKey(playerId) {
    return "cs2a:elo:" + playerId;
  }

  function fresh(ts, ttl, now) {
    return typeof ts === "number" && isFinite(ts) && now - ts < ttl;
  }

  /** "5 329" style thousands separator off: FACEIT prints ELO plain, so do we. */
  function formatElo(v) {
    return v == null ? "–" : String(v);
  }

  root.CS2A_ELO = {
    SEASONS_URL: SEASONS_URL,
    CACHE_VERSION: CACHE_VERSION,
    SEASON_LIST_TTL_MS: SEASON_LIST_TTL_MS,
    CURRENT_TTL_MS: CURRENT_TTL_MS,
    EMPTY_TTL_MS: EMPTY_TTL_MS,
    HISTORY_PAGE_SIZE: HISTORY_PAGE_SIZE,
    playerSeasonsUrl: playerSeasonsUrl,
    historyUrl: historyUrl,
    matchUrl: matchUrl,
    nicknameUrl: nicknameUrl,
    userIdOf: userIdOf,
    parseSeasonList: parseSeasonList,
    currentSeason: currentSeason,
    parsePlayerSeasons: parsePlayerSeasons,
    historyPeak: historyPeak,
    needsMoreHistory: needsMoreHistory,
    pastSeasonsCached: pastSeasonsCached,
    summarize: summarize,
    parseRoom: parseRoom,
    nextDelayMs: nextDelayMs,
    cacheKey: cacheKey,
    fresh: fresh,
    formatElo: formatElo,
    normalizeSharedUrl: normalizeSharedUrl,
    sharedUrlFor: sharedUrlFor,
    DEFAULT_SHARED_URL: DEFAULT_SHARED_URL,
    sharedReadUrl: sharedReadUrl,
    sharedWriteUrl: sharedWriteUrl,
    sharedToPerSeason: sharedToPerSeason,
    sharedSubmission: sharedSubmission,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
