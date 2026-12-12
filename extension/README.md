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
| `/api/stats/v1/stats/time/users/<id>/games/cs2?page=N&size=100` | current season peak (ELO after each match) | 350 / s, at most 4 in flight (see below) |
| `/api/statistics/v1/cs2/players/<id>/seasons` | `elo_highest` of every season | 5 / 30 s per IP |
| `/api/match/v2/match/<room id>` | the room's players | — |

Finished seasons never change, so the slow call runs once per player per
season and is kept in `chrome.storage.local`; the current season comes from the
fast history call (cached 5 min). Requests under one FACEIT limit wait for the
window its `RateLimit-*` headers name. The history call only accepts `size=30`
or `size=100` and offsets up to 200 (other forms are blocked by FACEIT's
firewall), so a current season longer than 300 matches shows “≥”.

**Burst within FACEIT's limit:** the slow calls (seasons, match-rounds) start
as many requests at once as `RateLimit-Remaining` still allows (checked live:
11 parallel seasons calls without a FACEIT login → exactly 5 × 200, the rest
429), the first call of an unknown limit goes alone, the rest wait for
`RateLimit-Reset`. A logged-in FACEIT user whose limit is higher gets the
bigger burst automatically: checked live (2026-12-08), logged in the seasons
call (`player-season-summary-authenticated`) and match-rounds
(`player-match-rounds-authenticated`) each have their own 6 / 20 s, so a room
loads about 3× faster than without a login.

**History burst:** FACEIT's own limit on the history call is 350 / s, but its
edge answers a burst (ten players × three pages at once, about 40 requests in a
second) with a 429 that carries no `RateLimit` headers. At most
`HISTORY_PARALLEL` (4) history requests are in flight, the others queue in
arrival order (every player's newest page first), and a header-less 429 waits
5 s, not a minute.

**Room opened from a profile:** a match clicked in a profile's match history
opens as a dialog (`[data-base-ui-portal] > [role="dialog"]`) over the page it
came from. That page stays mounted, visible and full size, only marked
`data-base-ui-inert`, and often shows the same room. While a dialog shows the
room's roster the badges go on the dialog's roster cards, never on the covered
page or on the scoreboard of the dialog's stats tab.

**Only roster cards get a badge:** a card is
`div[aria-haspopup="dialog"][data-base-ui-click-trigger]` under FACEIT's
`Roster__` / `RosterParty__` wrappers. The stats tab (`/room/<id>/scoreboard`)
renders 16 more elements of that shape outside the roster (the MVP card, the
accolade cards, the table's name cells), and other extensions such as FACEIT
Visuals add their own nickname badges; none of them gets ours. There is no
guessing a card by its size any more.

**Recent form:** the panel's view list switches between season peaks and
the form over the last 30 / 60 / 100 matches: FACEIT rating, K/D, ADR and win
rate in the row, K/R, kills per match, HS% and round swing after a click.
K/D, K/R, ADR, HS% and wins come from the history page the current peak
already reads (summed: K/D = kills / deaths, K/R = kills / rounds, ADR
weighted by rounds), so they cost no extra call. Rating and swing come from
`/statistics/v1/cs2/players/{id}/match-rounds?limit=30` (only that form is
allowed, 6 requests / 20 s), are read only while the form view is open and
cover the last 30 matches. Green / red thresholds: `FORM_THRESHOLDS` in
`lib/elo.js`. Rating and swing use FACEIT's own steps (read from its
`FaceitRating` / `FaceitRatingSwing` components and checked on a scoreboard):
rating below 0.90 red, 0.90–1.29 neutral, from 1.30 green, from 1.80
FACEIT's "high impact" orange-to-yellow; swing below −1% red, from +15% green,
neutral between (so on FACEIT a swing is almost never green).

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
first player-card heuristic for the badge (since replaced by the roster card
above), the nickname → id fallback (`/api/users/v1/nicknames/<nick>`) when the seasons
call doesn't know the room's id, and a cooldown that survives a page reload.
Not taken: hard-coded season ids (S10 starts 2026-12-09; the season list is
read from FACEIT instead), the 6 h cache of finished seasons (kept for good
here) and 3–4 parallel seasons calls (the limit is 5 / 30 s, so they end in
429s).

Loading it locally (not published in any store): `docs/TESTOWANIE.md`, section 12.
