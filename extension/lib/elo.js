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
 *  - recent form (ADR, K/D, K/R, kills, HS%, wins over the last 30/60/100
 *    matches) comes from the first history page the current peak already
 *    reads (fields per FACEIT's /api/config/v1/games/cs2/stats/mapping:
 *    i6 kills, i8 deaths, i12 rounds, i13 headshots, c10 ADR, i10 win).
 *  - matchRoundsUrl: FACEIT rating and round swing per match, last 30
 *    matches only (any other limit/offset is refused with 403). Limit
 *    "player-match-rounds-authenticated" 6 / 20 s, so it is read only while
 *    the form view is open and cached for CURRENT_TTL_MS.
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

  function matchRoundsUrl(playerId) {
    return ORIGIN + "/api/statistics/v1/cs2/players/" + encodeURIComponent(playerId) + "/match-rounds?limit=30";
  }

  /** The first of `keys` that `obj` has (FACEIT answers snake_case today, camelCase before). */
  function pick(obj, keys) {
    for (var i = 0; i < keys.length; i++) if (obj[keys[i]] != null) return obj[keys[i]];
    return null;
  }

  /**
   * match-rounds payload → { matches, rating, swing } averaged over its matches (5v5), or null.
   * Rows are payload.cs2.match_rounds[] with faceit_rating / faceit_round_swing_avg / game_mode
   * (seen 2026-12-08); the camelCase form (matchRounds, faceitRating …) is read too.
   */
  function parseRatings(json) {
    var cs2 = json && json.payload && json.payload.cs2;
    var list = cs2 && (Array.isArray(cs2.match_rounds) ? cs2.match_rounds : cs2.matchRounds);
    if (!Array.isArray(list)) return null;
    var r = 0;
    var nr = 0;
    var sw = 0;
    var ns = 0;
    list.forEach(function (m) {
      if (!m || typeof m !== "object") return;
      var mode = pick(m, ["game_mode", "gameMode"]);
      if (mode && mode !== "5v5") return;
      var rating = num(pick(m, ["faceit_rating", "faceitRating"]));
      var swing = num(pick(m, ["faceit_round_swing_avg", "faceitRoundSwingAvg"]));
      if (rating != null) {
        r += rating;
        nr += 1;
      }
      if (swing != null) {
        sw += swing;
        ns += 1;
      }
    });
    if (!nr && !ns) return { matches: 0, rating: null, swing: null };
    return { matches: Math.max(nr, ns), rating: nr ? r / nr : null, swing: ns ? sw / ns : null };
  }

  /**
   * Good / bad thresholds per stat (green at or above `good`, red below
   * `bad`; swing is a share of a round, shown as %). Typical FACEIT values:
   * K/D 1.0, ADR ~75, rating 1.0.
   *
   * Rating and swing use FACEIT's own steps, read from its FaceitRating and
   * FaceitRatingSwing components on faceit.com (12.12.2026) and checked on a
   * scoreboard: rating below 0.90 red, from 1.30 green, from 1.80 FACEIT's
   * "high impact" (orange to yellow); swing below -1% red, from +15% green.
   * FACEIT compares the raw value, so do we.
   */
  var FORM_THRESHOLDS = {
    kd: { good: 1.1, bad: 0.9 },
    kr: { good: 0.8, bad: 0.65 },
    adr: { good: 85, bad: 70 },
    kills: { good: 20, bad: 15 },
    hs: { good: 50, bad: 35 },
    winRate: { good: 55, bad: 45 },
    rating: { high: 1.8, good: 1.3, bad: 0.9 },
    swing: { good: 0.15, bad: -0.01 },
  };

  /** "high" | "good" | "bad" | "" for a stat value ("high" only where a threshold has it: the rating). */
  function formGrade(key, v) {
    var t = FORM_THRESHOLDS[key];
    if (!t || v == null || !isFinite(v)) return "";
    if (t.high != null && v >= t.high) return "high";
    if (v >= t.good) return "good";
    if (v < t.bad) return "bad";
    return "";
  }

  /** Swing 0.0312 → "+3.1%". */
  function formatSwing(v) {
    if (v == null || !isFinite(v)) return "–";
    var pct = v * 100;
    return (pct > 0 ? "+" : "") + pct.toFixed(1) + "%";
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

  /**
   * The season running at `now`: the one marked active (until its end date), else the one whose
   * dates hold `now`. Between two seasons (S9 ended 2026-12-08 16:00Z, S10 starts the next day)
   * no season runs and this is null.
   */
  function currentSeason(seasons, now) {
    var active = null;
    var byDate = null;
    (seasons || []).forEach(function (s) {
      var notEnded = s.to == null || now < s.to;
      if (s.active && notEnded) active = s;
      if (s.from != null && s.from <= now && notEnded) byDate = s;
    });
    return active || byDate;
  }

  /**
   * Whether the ELO in a room's roster is the players' ELO now, in the running season. A finished
   * room shows the ELO from back then (open an old match from your best days and it would become
   * this season's peak), and between two seasons nothing runs. So: the match is still on, a season
   * has started, and the room was created after its start.
   */
  function roomEloCurrent(json, seasons, now) {
    var p = json && json.payload;
    if (!p || typeof p !== "object") return false;
    var state = String(p.state || p.status || "").toUpperCase();
    if (!state || /FINISHED|CANCELL?ED|ABORTED/.test(state) || p.finishedAt) return false;
    var cur = currentSeason(seasons, now);
    if (!cur || cur.from == null || cur.from > now) return false;
    var created = time(p.createdAt) || time(p.configuredAt) || time(p.startedAt);
    return created != null && created >= cur.from;
  }

  /**
   * Number of the season running now, or between two seasons the one coming next (every season
   * below it has ended). What the shared cache counts as "finished": seasons below this number.
   */
  function seasonNumberNow(seasons, now) {
    var cur = currentSeason(seasons, now);
    if (cur) return cur.number;
    var last = 0;
    (seasons || []).forEach(function (s) {
      if (s.to != null && s.to <= now && s.number > last) last = s.number;
    });
    return last ? last + 1 : null;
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

  // ─── recent form (last 30 / 60 / 100 matches) ─────────────
  var FORM_WINDOWS = [30, 60, 100];

  /** History page (newest first) → compact rows of played 5v5 matches, at most 100. */
  function formRows(page) {
    var out = [];
    (Array.isArray(page) ? page : []).forEach(function (m) {
      if (!m || out.length >= 100 || (m.gameMode && m.gameMode !== "5v5")) return;
      var k = num(m.i6);
      var d = num(m.i8);
      if (k == null || d == null) return;
      out.push({ k: k, d: d, r: num(m.i12), adr: num(m.c10), h: num(m.i13), w: String(m.i10) === "1" ? 1 : 0 });
    });
    return out;
  }

  /**
   * The newest `n` rows summed, not averages of averages: K/D = kills / deaths,
   * K/R = kills / rounds, ADR weighted by rounds, HS% = headshots / kills.
   * → { matches, kills (per match), kd, kr, adr, hs, winRate } | null
   */
  function recentForm(rows, n) {
    var take = (Array.isArray(rows) ? rows : []).slice(0, n);
    if (!take.length) return null;
    var t = { k: 0, d: 0, w: 0, kR: 0, r: 0, dmg: 0, rAdr: 0, h: 0, kH: 0 };
    take.forEach(function (x) {
      t.k += x.k;
      t.d += x.d;
      t.w += x.w;
      if (x.r != null && x.r > 0) {
        t.r += x.r;
        t.kR += x.k;
        if (x.adr != null) {
          t.dmg += x.adr * x.r;
          t.rAdr += x.r;
        }
      }
      if (x.h != null) {
        t.h += x.h;
        t.kH += x.k;
      }
    });
    return {
      matches: take.length,
      kills: t.k / take.length,
      kd: t.d > 0 ? t.k / t.d : t.k > 0 ? t.k : null,
      kr: t.r > 0 ? t.kR / t.r : null,
      adr: t.rAdr > 0 ? t.dmg / t.rAdr : null,
      hs: t.kH > 0 ? (t.h / t.kH) * 100 : null,
      winRate: (t.w / take.length) * 100,
    };
  }

  /** "form30" → 30, anything else → null (the peak view). */
  function formWindow(view) {
    var m = /^form(\d+)$/.exec(String(view || ""));
    var n = m ? Number(m[1]) : null;
    return n != null && FORM_WINDOWS.indexOf(n) >= 0 ? n : null;
  }

  function formatStat(v, digits) {
    return v == null || !isFinite(v) ? "–" : v.toFixed(digits);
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
    // The same between two seasons, when no season is current.
    var fetchedIn = null;
    (seasons || []).forEach(function (s) {
      if (s.id === entry.currentId) fetchedIn = s;
    });
    if (fetchedIn && fetchedIn.to != null && fetchedIn.to <= now && (entry.ts || 0) < fetchedIn.to) return false;
    return true;
  }

  /**
   * Everything the room shows for one player.
   * seasons: parseSeasonList; perSeason: parsePlayerSeasons (may be null while loading);
   * live: historyPeak of the current season (may be null); roomElo: ELO in the room, only when
   * roomEloCurrent says it is today's ELO (else null).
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

  /**
   * History requests in flight at once. FACEIT's own limit on the history is
   * 350 / s, but its edge answers a burst (about 40 requests in a second, ten
   * players × three pages) with a 429 that carries no RateLimit headers.
   */
  var HISTORY_PARALLEL = 4;

  /**
   * At most `max` tasks at once; the others wait in arrival order, so the
   * first page of every player goes out before anyone's older pages.
   */
  function createGate(max) {
    var busy = 0;
    var queue = [];
    return {
      enter: function () {
        if (busy < max) {
          busy += 1;
          return Promise.resolve();
        }
        return new Promise(function (resolve) {
          queue.push(resolve);
        });
      },
      leave: function () {
        var next = queue.shift();
        if (next) next();
        else busy = Math.max(0, busy - 1);
      },
      busy: function () {
        return busy;
      },
      waiting: function () {
        return queue.length;
      },
    };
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
    var nowNum = seasonNumberNow(seasons, now);
    if (!entry || !entry.seasons || typeof entry.upTo !== "number" || nowNum == null) return null;
    if (entry.upTo < nowNum - 1) return null;
    var out = {};
    (seasons || []).forEach(function (s) {
      var v = entry.seasons[String(s.number)];
      if (!v || s.number >= nowNum) return;
      var peak = elo(v.peak);
      if (peak == null) return;
      out[s.id] = { matches: num(v.matches) || 0, start: null, end: elo(v.end), peak: peak, calibrating: false };
    });
    return out;
  }

  /** What we send after fetching a player from FACEIT ourselves: finished seasons only. */
  function sharedSubmission(playerId, perSeason, seasons, now) {
    var nowNum = seasonNumberNow(seasons, now);
    if (nowNum == null || !perSeason) return null;
    var out = {};
    (seasons || []).forEach(function (s) {
      var p = perSeason[s.id];
      if (!p || s.number >= nowNum || p.peak == null) return;
      var row = { peak: p.peak };
      if (p.end != null && p.end <= p.peak) row.end = p.end;
      if (p.matches) row.matches = p.matches;
      out[String(s.number)] = row;
    });
    return { playerId: playerId, active: nowNum, seasons: out };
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
    roomEloCurrent: roomEloCurrent,
    seasonNumberNow: seasonNumberNow,
    parsePlayerSeasons: parsePlayerSeasons,
    historyPeak: historyPeak,
    needsMoreHistory: needsMoreHistory,
    pastSeasonsCached: pastSeasonsCached,
    summarize: summarize,
    parseRoom: parseRoom,
    nextDelayMs: nextDelayMs,
    HISTORY_PARALLEL: HISTORY_PARALLEL,
    createGate: createGate,
    headerNumber: num,
    cacheKey: cacheKey,
    fresh: fresh,
    formatElo: formatElo,
    FORM_WINDOWS: FORM_WINDOWS,
    formRows: formRows,
    recentForm: recentForm,
    formWindow: formWindow,
    matchRoundsUrl: matchRoundsUrl,
    parseRatings: parseRatings,
    FORM_THRESHOLDS: FORM_THRESHOLDS,
    formGrade: formGrade,
    formatSwing: formatSwing,
    formatStat: formatStat,
    normalizeSharedUrl: normalizeSharedUrl,
    sharedUrlFor: sharedUrlFor,
    DEFAULT_SHARED_URL: DEFAULT_SHARED_URL,
    sharedReadUrl: sharedReadUrl,
    sharedWriteUrl: sharedWriteUrl,
    sharedToPerSeason: sharedToPerSeason,
    sharedSubmission: sharedSubmission,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
