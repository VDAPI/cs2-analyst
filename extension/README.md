# CS2 Analyst — browser extension (S26)

Adds an **“Analizuj w CS2 Analyst” / “Analyze in CS2 Analyst”** button to FACEIT
match rooms (`https://www.faceit.com/<lang>/cs2/room/<match id>`). The button
opens `<app>/faceit/room/<match id>`, which shows the report when the match is
analysed, or the match list with that match selected in the FACEIT picker.
Nothing is downloaded until the player clicks “Analizuj zaznaczone” in the app.

- Manifest V3, works in Chrome / Edge / Brave and Firefox (115+).
- Permissions: `storage` only (the app address, default `http://localhost:3000`,
  set by clicking the extension icon).
- `lib/room.js` holds the pure helpers (room link → match id, app link); the
  repo test `npm run test:integrations` checks them, the manifest and the PL/EN
  messages in `_locales/`.

## Peak ELO per season (`elo.js`, `lib/elo.js`)

In a match room a “Peak ELO” panel lists both teams: ELO now, peak this
season, best peak of every CS2 season (tap a player for all seasons), and a
`PEAK <elo> S<n>` badge goes next to nicknames on the page. Both can be turned
off on the settings page. Calls go to FACEIT's own web API from the page
(same origin, no key, no host permission):

| Call | Used for | FACEIT limit |
| --- | --- | --- |
| `/api/statistics/v1/cs2/seasons` | season numbers and dates | 10 / 20 s, cached 6 h |
| `/api/stats/v1/stats/time/users/<id>/games/cs2?page=N&size=100` | current season peak (ELO after each match) | 350 / s |
| `/api/statistics/v1/cs2/players/<id>/seasons` | `elo_highest` of every season | 5 / 30 s per IP |
| `/api/match/v2/match/<room id>` | the room's players | — |

Finished seasons never change, so the slow call runs once per player per
season and is kept in `chrome.storage.local`; the current season comes from the
fast history call (cached 5 min). Requests under one FACEIT limit wait for the
window its `RateLimit-*` headers name. The history call only accepts `size=30`
or `size=100` and offsets up to 200 (other forms are blocked by FACEIT's
firewall), so a current season longer than 300 matches shows “≥”.

**Shared cache (on by default):** the extension uses the project's Worker
`https://cs2a-peak-cache.cs2a-peak-cache.workers.dev` (`cloudflare/peak-cache`,
deploy guide in its README, Polish); another address can be typed in the
settings, `off` disables it. The room first asks the Worker for every player's
finished seasons (one call) and only the players it doesn't know go to the slow
FACEIT call (5 requests / 30 s per IP, the only source of past-season peaks);
what we fetch is sent back (`text/plain` POST, no CORS preflight). The Worker
never calls FACEIT. An entry two different senders agreed on is final; one only
a single sender vouched for comes back `unconfirmed`: it shows at once and is
re-checked against FACEIT in the background (that check confirms it).

Taken from the owner's friend's “FACEIT Peak Elo” extension (v2.1.2): the
player-card heuristic for the badge (pinned to the card's top-right corner),
the nickname → id fallback (`/api/users/v1/nicknames/<nick>`) when the seasons
call doesn't know the room's id, and a cooldown that survives a page reload.
Not taken: hard-coded season ids (S10 starts 2026-12-09; the season list is
read from FACEIT instead), the 6 h cache of finished seasons (kept for good
here) and 3–4 parallel seasons calls (the limit is 5 / 30 s, so they end in
429s).

Loading it locally (not published in any store): `docs/TESTOWANIE.md`, section 12.
