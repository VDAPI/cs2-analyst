/*
 * CS2 Analyst extension: peak ELO of every FACEIT CS2 season for the ten
 * players of a match room. A panel lists both teams (ELO now, peak this
 * season, best season peak, every season on tap) and a small badge goes next
 * to each nickname on the page.
 *
 * Fast by design (see lib/elo.js for the endpoints and their limits):
 *  - the current season's peak comes from the per-match ELO history, whose
 *    limit is 350 / s, so all ten players fill in at once;
 *  - finished seasons come from the slow per-player seasons call (5 / 30 s per
 *    IP) once per player per season, then from chrome.storage.local forever;
 *  - requests under one FACEIT limit go one at a time and wait for the window
 *    FACEIT's RateLimit headers name, instead of failing.
 * Calls go to www.faceit.com from the page itself (same origin, the player's
 * own session), so the extension needs no host permission.
 */
(function () {
  "use strict";
  var api = chrome;
  var E = CS2A_ELO;
  var PANEL_ID = "cs2a-elo-panel";
  var BADGE_CLASS = "cs2a-elo-badge";
  var MARK_ATTR = "data-cs2a-elo";

  // Firefox content scripts fetch with the extension's own origin; content.fetch is the page's.
  /* global content */
  var pageFetch = typeof content !== "undefined" && content && typeof content.fetch === "function" ? content.fetch.bind(content) : window.fetch.bind(window);

  function message(key, fallback, subs) {
    try {
      return api.i18n.getMessage(key, subs) || fallback;
    } catch {
      return fallback;
    }
  }

  // ─── storage ───────────────────────────────────────────────
  function storageGet(key) {
    return new Promise(function (resolve) {
      try {
        api.storage.local.get(key, function (items) {
          resolve(items ? items[key] : undefined);
        });
      } catch {
        resolve(undefined);
      }
    });
  }

  function storageSet(key, value) {
    return new Promise(function (resolve) {
      try {
        var o = {};
        o[key] = value;
        api.storage.local.set(o, function () {
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  function readSettings() {
    return new Promise(function (resolve) {
      var defaults = { eloPanel: true, eloInline: true, peakCacheUrl: "", eloView: "peak" };
      try {
        api.storage.sync.get(defaults, function (items) {
          resolve(items || defaults);
        });
      } catch {
        resolve(defaults);
      }
    });
  }

  // ─── rate-limited fetch ────────────────────────────────────
  // Routes that FACEIT reports under the same limit name share its schedule.
  var limitOf = {};
  var nextAt = {};
  var THROTTLE_KEY = "cs2a:elo:throttle";
  // A cooldown FACEIT asked for outlives a page reload (from the friend's extension).
  var throttleReady = storageGet(THROTTLE_KEY).then(function (saved) {
    if (!saved || typeof saved !== "object") return;
    Object.keys(saved.limitOf || {}).forEach(function (r) {
      if (typeof saved.limitOf[r] === "string") limitOf[r] = saved.limitOf[r];
    });
    Object.keys(saved.nextAt || {}).forEach(function (l) {
      var at = saved.nextAt[l];
      if (typeof at === "number" && at > Date.now()) nextAt[l] = Math.max(nextAt[l] || 0, at);
    });
  });

  function saveThrottle() {
    storageSet(THROTTLE_KEY, { limitOf: limitOf, nextAt: nextAt });
  }

  function sleep(ms) {
    return new Promise(function (r) {
      setTimeout(r, ms);
    });
  }

  // Slots per FACEIT limit name, learned from RateLimit-Remaining / -Reset:
  // as many requests start at once as the window still allows (5 per 30 s on
  // the seasons call without a FACEIT login, more if FACEIT reports more), the
  // rest wait for the reset. The first call of an unknown limit goes alone.
  var budget = {}; // limit → { left, resetAt } | { probing: true }

  async function takeSlot(route) {
    for (;;) {
      var limit = limitOf[route] || route;
      var wait = (nextAt[limit] || 0) - Date.now();
      if (wait > 0) {
        await sleep(wait);
        continue;
      }
      var b = budget[limit];
      if (b && !b.probing && Date.now() >= b.resetAt) b = budget[limit] = null; // window over: probe again
      if (!b) {
        budget[limit] = { probing: true };
        return;
      }
      if (b.probing) {
        await sleep(50);
        continue;
      }
      if (b.left > 0) {
        b.left -= 1;
        return;
      }
      await sleep(Math.max(50, b.resetAt - Date.now()));
    }
  }

  function learnBudget(limit, res, sentLimit) {
    var remaining = E.headerNumber(res.headers.get("ratelimit-remaining"));
    var reset = E.headerNumber(res.headers.get("ratelimit-reset"));
    var b = budget[limit];
    if (sentLimit !== limit && budget[sentLimit] && budget[sentLimit].probing) delete budget[sentLimit];
    if (remaining == null || reset == null) {
      if (b && b.probing) budget[limit] = { left: 1, resetAt: Date.now() + 1000 };
      return;
    }
    var resetAt = Date.now() + Math.max(reset, 0) * 1000 + 200;
    if (!b || b.probing || resetAt > b.resetAt + 1000) budget[limit] = { left: remaining, resetAt: resetAt };
    else b.left = Math.min(b.left, remaining);
  }

  // `parallel` routes (FACEIT allows hundreds a second) skip the slots but
  // still honour a cooldown FACEIT asked for, and at most HISTORY_PARALLEL of
  // them are in flight at once (a bigger burst gets an edge 429).
  var parallelGate = E.createGate(E.HISTORY_PARALLEL);

  function limited(route, url, parallel) {
    return (async function () {
      await throttleReady;
      for (var attempt = 1; ; attempt++) {
        var sentLimit = limitOf[route] || route;
        if (parallel) {
          for (;;) {
            var wait = (nextAt[sentLimit] || 0) - Date.now();
            if (wait > 0) await sleep(wait);
            await parallelGate.enter();
            if ((nextAt[sentLimit] || 0) <= Date.now()) break;
            parallelGate.leave(); // a cooldown began while this one queued
          }
        } else {
          await takeSlot(route);
          sentLimit = limitOf[route] || route;
        }
        var res;
        try {
          res = await pageFetch(url, { credentials: "include", headers: { Accept: "application/json" } });
        } catch (err) {
          // A failed probe must not leave the others waiting for its answer.
          if (budget[sentLimit] && budget[sentLimit].probing) delete budget[sentLimit];
          throw err;
        } finally {
          if (parallel) parallelGate.leave();
        }
        var name = res.headers.get("x-faceit-ratelimit-name");
        var limit = sentLimit;
        if (name) {
          nextAt[name] = Math.max(nextAt[name] || 0, nextAt[sentLimit] || 0);
          limitOf[route] = name;
          limit = name;
        }
        if (!parallel) learnBudget(limit, res, sentLimit);
        var retryable = res.status === 429 || res.status === 503;
        if (parallel || retryable) {
          var delay = E.nextDelayMs(res.status, function (h) {
            return res.headers.get(h);
          });
          nextAt[limit] = Math.max(nextAt[limit] || 0, Date.now() + delay);
          if (retryable && budget[limit] && !budget[limit].probing) budget[limit].left = 0;
          if (delay > 1000 || name) saveThrottle();
        } else if (name) saveThrottle();
        if (retryable && attempt < 3) continue;
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }
    })();
  }

  // ─── data ──────────────────────────────────────────────────
  var seasonListPromise = null;

  function seasonList() {
    if (seasonListPromise) return seasonListPromise;
    seasonListPromise = (async function () {
      var cached = await storageGet("cs2a:elo:seasons");
      if (cached && cached.v === E.CACHE_VERSION && E.fresh(cached.ts, E.SEASON_LIST_TTL_MS, Date.now()) && Array.isArray(cached.list)) return cached.list;
      try {
        var list = E.parseSeasonList(await limited("seasons", E.SEASONS_URL));
        if (list && list.length) {
          await storageSet("cs2a:elo:seasons", { v: E.CACHE_VERSION, ts: Date.now(), list: list });
          return list;
        }
      } catch (err) {
        console.warn("[CS2 Analyst] season list", err);
      }
      return cached && Array.isArray(cached.list) ? cached.list : [];
    })();
    seasonListPromise.catch(function () {
      seasonListPromise = null;
    });
    return seasonListPromise;
  }

  async function currentPeak(playerId, season) {
    var key = "cs2a:elo:live:" + playerId;
    var cached = await storageGet(key);
    if (cached && Array.isArray(cached.form) && cached.seasonId === (season && season.id) && E.fresh(cached.ts, E.CURRENT_TTL_MS, Date.now())) return cached;
    var from = season ? season.from : null;
    var pages = [];
    for (var page = 0; ; page++) {
      var rows = await limited("history", E.historyUrl(playerId, page), true);
      pages.push(rows);
      if (!E.needsMoreHistory(rows, from, pages.length)) break;
    }
    var live = E.historyPeak(pages, from);
    // The first page (newest 100 matches) also gives the recent form.
    var entry = { ts: Date.now(), seasonId: season ? season.id : null, live: live, form: E.formRows(pages[0]) };
    await storageSet(key, entry);
    return entry;
  }

  /** FACEIT rating + swing of the last 30 matches (slow call, only for the form view). */
  async function recentRatings(playerId) {
    // v2: answers parsed before snake_case support were stored as "no rating"
    var key = "cs2a:elo:ratings:v2:" + playerId;
    var cached = await storageGet(key);
    if (cached && E.fresh(cached.ts, E.CURRENT_TTL_MS, Date.now())) return cached.ratings;
    var ratings = E.parseRatings(await limited("match-rounds", E.matchRoundsUrl(playerId)));
    await storageSet(key, { ts: Date.now(), ratings: ratings });
    return ratings;
  }

  /** Starts the rating calls for the room once the form view is shown. */
  function loadRatings() {
    if (!state || state.ratingsAsked) return;
    var ready = state.teams.every(function (t) {
      return t.players.every(function (p) {
        return !!state.info[p.id];
      });
    });
    if (!ready) return; // load() calls this again once every player has an entry
    state.ratingsAsked = true;
    var matchId = state.matchId;
    state.teams.forEach(function (t) {
      t.players.forEach(function (p) {
        var info = state.info[p.id];
        if (!info) return;
        recentRatings(p.id)
          .then(function (r) {
            info.ratings = r;
          })
          .catch(function (err) {
            info.ratings = null;
            console.warn("[CS2 Analyst] ratings", p.nickname, err);
          })
          .then(update(matchId));
      });
    });
  }

  // ─── shared cache ──────────────────────────────────────────
  function sharedBase() {
    return E.sharedUrlFor(settings.peakCacheUrl);
  }

  /** One read for the room's players without a local cache → { <id>: shared entry }. */
  async function readShared(ids) {
    var base = sharedBase();
    if (!base || !ids.length) return {};
    try {
      // Never let a slow cache hold the room: after 2.5 s FACEIT is asked instead.
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctrl
        ? setTimeout(function () {
            ctrl.abort();
          }, 2500)
        : null;
      var res;
      try {
        res = await pageFetch(E.sharedReadUrl(base, ids), { credentials: "omit", signal: ctrl ? ctrl.signal : undefined });
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!res.ok) return {};
      var json = await res.json();
      return (json && json.players) || {};
    } catch (err) {
      console.warn("[CS2 Analyst] shared peak cache", err);
      return {};
    }
  }

  function shareSeasons(playerId, perSeason, seasons) {
    var base = sharedBase();
    var body = base && E.sharedSubmission(playerId, perSeason, seasons, Date.now());
    if (!body || !Object.keys(body.seasons).length) return;
    // text/plain keeps it a simple request (no CORS preflight); the Worker parses JSON either way.
    pageFetch(E.sharedWriteUrl(base), { method: "POST", credentials: "omit", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) }).catch(function () {});
  }

  /**
   * Past seasons of one player: local cache → shared cache → FACEIT.
   * A shared entry only one sender vouched for (`unconfirmed`) is shown at
   * once and then checked against FACEIT in the background; `onChecked`
   * receives FACEIT's own numbers (our submission also confirms the entry).
   */
  async function playerSeasons(playerId, nickname, seasons, shared, onChecked) {
    var key = E.cacheKey(playerId);
    var cached = await storageGet(key);
    var now = Date.now();
    if (E.pastSeasonsCached(cached, seasons, now)) return cached.seasons;
    var entry = shared && shared[playerId];
    var fromShared = E.sharedToPerSeason(entry, seasons, now);
    if (fromShared) {
      var curS = E.currentSeason(seasons, now);
      var unconfirmed = !!entry.unconfirmed;
      await storageSet(key, { v: E.CACHE_VERSION, ts: now, currentId: curS ? curS.id : null, empty: false, unconfirmed: unconfirmed, seasons: fromShared });
      if (unconfirmed && onChecked) {
        fetchPlayerSeasons(playerId, nickname, seasons)
          .then(onChecked)
          .catch(function (err) {
            console.warn("[CS2 Analyst] seasons check", nickname, err);
          });
      }
      return fromShared;
    }
    return fetchPlayerSeasons(playerId, nickname, seasons);
  }

  async function fetchPlayerSeasons(playerId, nickname, seasons) {
    var json;
    try {
      json = await limited("player-seasons", E.playerSeasonsUrl(playerId));
    } catch (err) {
      // From the friend's extension: when the room id isn't the one the seasons API
      // knows (404/400), ask FACEIT for the player's id by nickname and retry once.
      if (!nickname || !/HTTP (400|404)/.test(String(err && err.message))) throw err;
      var user = await limited("users", E.nicknameUrl(nickname), true);
      var otherId = E.userIdOf(user);
      if (!otherId || otherId === playerId) throw err;
      json = await limited("player-seasons", E.playerSeasonsUrl(otherId));
    }
    var parsed = E.parsePlayerSeasons(json);
    if (!parsed) throw new Error("bad seasons payload");
    var now = Date.now();
    var cur = E.currentSeason(seasons, now);
    var empty = Object.keys(parsed).length === 0;
    await storageSet(E.cacheKey(playerId), { v: E.CACHE_VERSION, ts: now, currentId: cur ? cur.id : null, empty: empty, seasons: parsed });
    shareSeasons(playerId, parsed, seasons);
    return parsed;
  }

  // ─── UI ────────────────────────────────────────────────────
  var state = null; // { matchId, teams, info: { [playerId]: { perSeason, live, error } }, seasons, open: {} }
  var settings = { eloPanel: true, eloInline: true, peakCacheUrl: "", eloView: "peak" };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function summaryFor(p) {
    var info = state.info[p.id] || {};
    // The room's ELO counts for this season only in a live room of this season (see roomEloCurrent)
    return E.summarize(state.seasons, info.perSeason || null, info.live || null, state.roomEloNow ? p.elo : null, Date.now());
  }

  function seasonLabel(n) {
    return "S" + n;
  }

  function tooltip(p, s) {
    var lines = [p.nickname];
    s.rows.forEach(function (r) {
      lines.push(seasonLabel(r.number) + ": " + message("eloPeak", "peak") + " " + (r.approx ? "≥" : "") + E.formatElo(r.peak) + (r.matches ? " · " + r.matches + " " + message("eloMatches", "meczów") : ""));
    });
    return lines.join("\n");
  }

  function render() {
    if (!state) return;
    if (settings.eloPanel) renderPanel();
    else removePanel();
    if (settings.eloInline) renderBadges();
  }

  function removePanel() {
    var n = document.getElementById(PANEL_ID);
    if (n) n.remove();
  }

  function renderPanel() {
    var panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = el("section");
      panel.id = PANEL_ID;
      panel.setAttribute("aria-label", message("eloPanelTitle", "Peak ELO"));
      // A phone screen would be mostly panel: start folded there (badges still show).
      if (window.innerWidth < 600) panel.setAttribute("data-collapsed", "1");
      document.body.appendChild(panel);
    }
    var collapsed = panel.getAttribute("data-collapsed") === "1";
    panel.textContent = "";

    var head = el("button", "cs2a-elo-head");
    head.type = "button";
    head.setAttribute("aria-expanded", collapsed ? "false" : "true");
    head.appendChild(el("span", "cs2a-elo-title", message("eloPanelTitle", "Peak ELO")));
    var cur = E.currentSeason(state.seasons, Date.now());
    if (cur) head.appendChild(el("span", "cs2a-elo-sub", message("eloSeasonNow", "sezon") + " " + seasonLabel(cur.number)));
    head.appendChild(el("span", "cs2a-elo-toggle", collapsed ? "+" : "–"));
    head.addEventListener("click", function () {
      panel.setAttribute("data-collapsed", collapsed ? "0" : "1");
      renderPanel();
    });
    panel.appendChild(head);
    if (collapsed) return;

    var formN = E.formWindow(settings.eloView);
    var bar = el("div", "cs2a-elo-bar");
    var select = el("select", "cs2a-elo-view");
    select.setAttribute("aria-label", message("eloViewLabel", "Widok"));
    [["peak", message("eloViewPeak", "Peak ELO z sezonów")]].concat(
      E.FORM_WINDOWS.map(function (n) {
        return ["form" + n, message("eloViewForm", "Forma: ostatnie $1 meczów", [String(n)]).replace("$1", String(n))];
      }),
    ).forEach(function (o) {
      var opt = el("option", null, o[1]);
      opt.value = o[0];
      if (o[0] === (formN ? "form" + formN : "peak")) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener("change", function () {
      settings.eloView = select.value;
      try {
        api.storage.sync.set({ eloView: select.value });
      } catch {
        /* kept for this page only */
      }
      renderPanel();
    });
    bar.appendChild(select);
    panel.appendChild(bar);
    if (formN) {
      renderForm(panel, formN);
      return;
    }

    var body = el("div", "cs2a-elo-body");
    var cols = el("div", "cs2a-elo-row cs2a-elo-cols");
    cols.appendChild(el("span", "cs2a-elo-nick", ""));
    cols.appendChild(el("span", "cs2a-elo-num", message("eloColNow", "teraz")));
    cols.appendChild(el("span", "cs2a-elo-num", cur ? seasonLabel(cur.number) : message("eloColSeason", "sezon")));
    cols.appendChild(el("span", "cs2a-elo-num", message("eloColBest", "najlepszy")));
    body.appendChild(cols);

    state.teams.forEach(function (team) {
      body.appendChild(el("div", "cs2a-elo-team", team.team));
      team.players.forEach(function (p) {
        var info = state.info[p.id] || {};
        var s = summaryFor(p);
        var row = el("button", "cs2a-elo-row");
        row.type = "button";
        row.title = tooltip(p, s);
        row.appendChild(el("span", "cs2a-elo-nick", p.nickname));
        row.appendChild(el("span", "cs2a-elo-num", E.formatElo(p.elo)));
        var curPeak = s.current && s.current.peak != null ? (s.current.approx ? "≥" : "") + s.current.peak : info.live === undefined && !info.error ? "…" : "–";
        row.appendChild(el("span", "cs2a-elo-num", curPeak));
        var best = el("span", "cs2a-elo-num cs2a-elo-best");
        if (info.perSeason === undefined && !info.error) best.textContent = "…";
        else if (s.best) {
          best.textContent = String(s.best.peak);
          best.appendChild(el("small", null, " " + seasonLabel(s.best.number)));
        } else best.textContent = "–";
        row.appendChild(best);
        row.addEventListener("click", function () {
          state.open[p.id] = !state.open[p.id];
          renderPanel();
        });
        body.appendChild(row);
        if (state.open[p.id]) {
          var chips = el("div", "cs2a-elo-seasons");
          if (!s.rows.length) chips.appendChild(el("span", "cs2a-elo-chip", message("eloNoSeasons", "brak sezonów")));
          s.rows.forEach(function (r) {
            var c = el("span", "cs2a-elo-chip" + (s.best && r.number === s.best.number ? " is-best" : ""));
            c.appendChild(el("b", null, seasonLabel(r.number)));
            c.appendChild(document.createTextNode(" " + (r.approx ? "≥" : "") + E.formatElo(r.peak)));
            if (r.matches) c.appendChild(el("small", null, " · " + r.matches));
            chips.appendChild(c);
          });
          if (info.perSeason === undefined && !info.error) chips.appendChild(el("span", "cs2a-elo-chip", message("eloLoadingPast", "starsze sezony…")));
          if (info.error) chips.appendChild(el("span", "cs2a-elo-chip is-error", message("eloError", "FACEIT nie odpowiedział")));
          body.appendChild(chips);
        }
      });
    });
    body.appendChild(el("p", "cs2a-elo-note", message("eloNote", "Peak = najwyższe ELO w sezonie. Kliknij gracza, żeby zobaczyć wszystkie sezony.")));
    panel.appendChild(body);
  }

  function statCell(cls, text, grade) {
    return el("span", cls + (grade ? " is-" + grade : ""), text);
  }

  /**
   * The form view over the last `n` matches: rating, K/D, ADR and win rate in
   * the row (fits 360 px); a click opens K/R, kills, HS% and swing. Rating and
   * swing exist for the last 30 matches only.
   */
  function renderForm(panel, n) {
    loadRatings();
    var body = el("div", "cs2a-elo-body");
    var cols = el("div", "cs2a-elo-row cs2a-elo-form cs2a-elo-cols");
    cols.appendChild(el("span", "cs2a-elo-nick", ""));
    [message("eloColRating", "rating"), "K/D", "ADR", message("eloColWin", "wygr.")].forEach(function (label) {
      cols.appendChild(el("span", "cs2a-elo-num", label));
    });
    body.appendChild(cols);
    state.teams.forEach(function (team) {
      body.appendChild(el("div", "cs2a-elo-team", team.team));
      team.players.forEach(function (p) {
        var info = state.info[p.id] || {};
        var f = info.form ? E.recentForm(info.form, n) : null;
        var r = info.ratings;
        var row = el("button", "cs2a-elo-row cs2a-elo-form");
        row.type = "button";
        row.appendChild(el("span", "cs2a-elo-nick", p.nickname));
        var ratingText = r === undefined ? "…" : r && r.rating != null ? E.formatStat(r.rating, 2) : "–";
        row.appendChild(statCell("cs2a-elo-num", ratingText, r ? E.formGrade("rating", r.rating) : ""));
        if (!f) {
          var empty = info.form === undefined ? "…" : "–";
          for (var i = 0; i < 3; i++) row.appendChild(el("span", "cs2a-elo-num", empty));
        } else {
          row.appendChild(statCell("cs2a-elo-num", E.formatStat(f.kd, 2), E.formGrade("kd", f.kd)));
          row.appendChild(statCell("cs2a-elo-num", E.formatStat(f.adr, 0), E.formGrade("adr", f.adr)));
          row.appendChild(statCell("cs2a-elo-num", E.formatStat(f.winRate, 0) + "%", E.formGrade("winRate", f.winRate)));
        }
        row.setAttribute("aria-expanded", state.open[p.id] ? "true" : "false");
        row.addEventListener("click", function () {
          state.open[p.id] = !state.open[p.id];
          renderPanel();
        });
        body.appendChild(row);
        if (state.open[p.id]) {
          var chips = el("div", "cs2a-elo-seasons");
          var chip = function (label, text, grade) {
            var c = el("span", "cs2a-elo-chip" + (grade ? " is-" + grade : ""));
            c.appendChild(el("b", null, label));
            c.appendChild(document.createTextNode(" " + text));
            chips.appendChild(c);
          };
          if (f) {
            chip("K/R", E.formatStat(f.kr, 2), E.formGrade("kr", f.kr));
            chip(message("eloColKills", "kille"), E.formatStat(f.kills, 1), E.formGrade("kills", f.kills));
            chip("HS", E.formatStat(f.hs, 0) + "%", E.formGrade("hs", f.hs));
          }
          if (r && r.swing != null) chip("swing", E.formatSwing(r.swing), E.formGrade("swing", r.swing));
          chips.appendChild(el("span", "cs2a-elo-chip", (f ? f.matches : 0) + " " + message("eloFormMatches", "meczów") + (r && r.matches ? " · rating/swing: " + r.matches : "")));
          body.appendChild(chips);
        }
      });
    });
    body.appendChild(el("p", "cs2a-elo-note", message("eloFormNote", "")));
    panel.appendChild(body);
  }

  function badgeText(s, info) {
    if (!s.best || !info || info.perSeason === undefined) return null;
    return message("eloBadge", "PEAK") + " " + s.best.peak + " " + seasonLabel(s.best.number);
  }

  // Player cards in the room. The card heuristic comes from the FACEIT Peak Elo
  // extension the owner's friend wrote (tested on the live room): from the
  // nickname, climb to the first ancestor that looks like a player card (has an
  // avatar, 220–700 × 48–260 px, ideally with "Matches/Rating/K/D" text) and pin
  // the badge to its top-right corner. Skips chat, menus, dialogs and the header.
  var SKIP_SELECTOR =
    'header, nav, aside, footer, textarea, input, [role="dialog"], [role="menu"], [role="menuitem"], [role="listbox"], [role="tooltip"], ' +
    '[data-radix-popper-content-wrapper], [data-floating-ui-portal], [class*="Modal"], [class*="modal"], [class*="Popover"], [class*="popover"], ' +
    '[class*="Dropdown"], [class*="dropdown"], [class*="ContextMenu"], [class*="Tooltip"], [class*="Drawer"], [class*="drawer"], ' +
    '[class*="Chat"], [class*="chat"], [class*="Message"], [class*="message"], [data-testid*="chat"]';
  var ROOM_SELECTOR = 'main, [id*="matchroom"], [class*="Matchroom"], [class*="matchroom"], [class*="Roster"], [class*="roster"]';

  // A room opened from a profile's match history is a Base UI dialog
  // ([data-base-ui-portal] > [role="dialog"]) over the page it was opened
  // from. That page stays mounted, visible and full size; it is only marked
  // data-base-ui-inert. While a dialog shows this room's roster, its cards get
  // the badges and the covered page is left alone.
  var INERT_SELECTOR = "[data-base-ui-inert], [inert]";
  var ROSTER_SELECTOR = '[class*="Roster"], [class*="roster"]';
  var DIALOG_SKIP_SELECTOR = SKIP_SELECTOR.split(", ")
    .filter(function (sel) {
      return ['[role="dialog"]', '[class*="Modal"]', '[class*="modal"]'].indexOf(sel) < 0;
    })
    .join(", ");

  /** The topmost open dialog with at least three of this room's players on roster cards, or null. */
  function roomDialog(byNick) {
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = dialogs.length - 1; i >= 0; i--) {
      var d = dialogs[i];
      if (d.closest(INERT_SELECTOR) || !d.getClientRects().length) continue;
      var seen = {};
      var count = 0;
      var walker = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
      while (count < 3 && walker.nextNode()) {
        var nick = (walker.currentNode.nodeValue || "").trim().toLowerCase();
        var parent = walker.currentNode.parentElement;
        if (byNick[nick] && !seen[nick] && parent && parent.closest(ROSTER_SELECTOR)) {
          seen[nick] = true;
          count += 1;
        }
      }
      if (count >= 3) return d;
    }
    return null;
  }

  function playerCard(node, dialog) {
    if (!node || !node.isConnected || node.closest("#" + PANEL_ID)) return null;
    var room;
    if (dialog) {
      // Inside the room dialog: no popovers, chat or menus, no dialog opened on
      // top of it, and only roster cards (the stats tab lists the same players).
      if (node.closest('[role="dialog"]') !== dialog) return null;
      var skip = node.closest(DIALOG_SKIP_SELECTOR);
      if (skip && dialog.contains(skip)) return null;
      room = node.closest(ROSTER_SELECTOR);
      if (!room || !dialog.contains(room)) return null;
    } else {
      if (node.closest(SKIP_SELECTOR) || node.closest(INERT_SELECTOR)) return null;
      room = node.closest(ROOM_SELECTOR);
      if (!room) return null;
    }
    var rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    var best = null;
    var box = node.parentElement;
    for (var depth = 0; depth < 8 && box && box !== room; depth++) {
      var r = box.getBoundingClientRect();
      if (box.querySelector("img, svg") && r.width >= 220 && r.width <= 700 && r.height >= 48 && r.height <= 260) {
        best = box;
        if (/Matches|Rating|Wins|K\/D|Mecze|Wygrane/i.test(box.textContent || "")) return box;
      }
      box = box.parentElement;
    }
    return best;
  }

  /** Elements showing a room nickname (inside `scope` when given): profile links first, then exact text. */
  function nicknameNodes(byNick, scope) {
    var out = [];
    var root = scope || document.querySelector("main") || document.body;
    root.querySelectorAll('a[href*="/players/"]').forEach(function (a) {
      var m = /\/players\/([^/?#]+)/.exec(a.getAttribute("href") || "");
      if (!m) return;
      var nick;
      try {
        nick = decodeURIComponent(m[1]).toLowerCase();
      } catch {
        nick = m[1].toLowerCase();
      }
      if (byNick[nick] && (a.textContent || "").trim().toLowerCase() === nick) out.push([a, byNick[nick]]);
    });
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var t = walker.currentNode;
      var p = byNick[(t.nodeValue || "").trim().toLowerCase()];
      var parent = t.parentElement;
      if (!p || !parent || parent.closest("." + BADGE_CLASS)) continue;
      if (["SCRIPT", "STYLE", "TITLE", "BUTTON", "TEXTAREA", "INPUT"].indexOf(parent.tagName) >= 0) continue;
      out.push([parent, p]);
    }
    return out;
  }

  function renderBadges() {
    var byNick = {};
    state.teams.forEach(function (t) {
      t.players.forEach(function (p) {
        byNick[p.nickname.toLowerCase()] = p;
      });
    });
    var dialog = roomDialog(byNick);
    var done = {};
    nicknameNodes(byNick, dialog).forEach(function (hit) {
      var p = hit[1];
      if (done[p.id]) return;
      var card = playerCard(hit[0], dialog);
      if (!card) return;
      done[p.id] = true;
      var badge = card.querySelector(":scope > ." + BADGE_CLASS);
      var s = summaryFor(p);
      var text = badgeText(s, state.info[p.id]);
      if (!text) {
        if (badge) badge.remove();
        return;
      }
      if (!badge) {
        card.classList.add("cs2a-elo-card");
        badge = el("span", BADGE_CLASS);
        badge.setAttribute(MARK_ATTR, p.id);
        card.appendChild(badge);
      }
      if (badge.textContent !== text) badge.textContent = text;
      badge.title = tooltip(p, s);
    });
  }

  function clearUi() {
    removePanel();
    document.querySelectorAll("." + BADGE_CLASS).forEach(function (n) {
      n.remove();
    });
    document.querySelectorAll(".cs2a-elo-card").forEach(function (n) {
      n.classList.remove("cs2a-elo-card");
    });
  }

  // ─── room lifecycle ────────────────────────────────────────
  var loadingFor = null;

  async function load(matchId) {
    loadingFor = matchId;
    var roomJson = await limited("match", E.matchUrl(matchId));
    var room = E.parseRoom(roomJson);
    if (loadingFor !== matchId || !room.length) return;
    var seasons = await seasonList();
    if (loadingFor !== matchId) return;
    var roomEloNow = E.roomEloCurrent(roomJson, seasons, Date.now());
    state = { matchId: matchId, teams: room, info: {}, seasons: seasons, open: {}, roomEloNow: roomEloNow };
    render();
    var cur = E.currentSeason(seasons, Date.now());
    var needShared = [];
    for (var ti = 0; ti < room.length; ti++) {
      for (var pi = 0; pi < room[ti].players.length; pi++) {
        var pid = room[ti].players[pi].id;
        if (!E.pastSeasonsCached(await storageGet(E.cacheKey(pid)), seasons, Date.now())) needShared.push(pid);
      }
    }
    var sharedPromise = readShared(needShared);
    room.forEach(function (t) {
      t.players.forEach(function (p) {
        var info = (state.info[p.id] = { perSeason: undefined, live: undefined, form: undefined, error: false });
        currentPeak(p.id, cur)
          .then(function (res) {
            info.live = res.live;
            info.form = res.form;
          })
          .catch(function (err) {
            info.live = null;
            info.form = null;
            console.warn("[CS2 Analyst] ELO history", p.nickname, err);
          })
          .then(update(matchId));
        sharedPromise
          .then(function (shared) {
            return playerSeasons(p.id, p.nickname, seasons, shared, function (checked) {
              info.perSeason = checked;
              update(matchId)();
            });
          })
          .then(function (perSeason) {
            info.perSeason = perSeason;
          })
          .catch(function (err) {
            info.error = true;
            console.warn("[CS2 Analyst] seasons", p.nickname, err);
          })
          .then(update(matchId));
      });
    });
    if (E.formWindow(settings.eloView) && settings.eloPanel) loadRatings();
  }

  function update(matchId) {
    return function () {
      if (state && state.matchId === matchId) render();
    };
  }

  var lastId = null;
  function check() {
    var id = CS2A.roomMatchId(location.href);
    if (id === lastId) return;
    lastId = id;
    state = null;
    loadingFor = null;
    clearUi();
    if (!id || (!settings.eloPanel && !settings.eloInline)) return;
    load(id).catch(function (err) {
      console.warn("[CS2 Analyst] room", err);
    });
  }

  var badgeTimer = null;
  var observer = new MutationObserver(function (records) {
    if (!state || !settings.eloInline || badgeTimer) return;
    var ours = records.every(function (r) {
      var t = r.target instanceof Element ? r.target : r.target.parentElement;
      return t && (t.closest("#" + PANEL_ID) || t.classList.contains(BADGE_CLASS));
    });
    if (ours) return;
    badgeTimer = setTimeout(function () {
      badgeTimer = null;
      if (state && settings.eloInline) renderBadges();
    }, 400);
  });

  readSettings().then(function (s) {
    settings = s;
    check();
    setInterval(check, 1000);
    window.addEventListener("popstate", check);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  try {
    api.storage.onChanged.addListener(function (changes, area) {
      if (area === "sync" && changes.peakCacheUrl) settings.peakCacheUrl = changes.peakCacheUrl.newValue || "";
      if (area === "sync" && changes.eloView) {
        settings.eloView = changes.eloView.newValue || "peak";
        if (state && settings.eloPanel) renderPanel();
      }
      if (area !== "sync" || (!changes.eloPanel && !changes.eloInline)) return;
      if (changes.eloPanel) settings.eloPanel = changes.eloPanel.newValue !== false;
      if (changes.eloInline) settings.eloInline = changes.eloInline.newValue !== false;
      clearUi();
      if (state) render();
      else {
        lastId = null;
        check();
      }
    });
  } catch {
    /* storage events unavailable: settings apply on the next page load */
  }
})();
