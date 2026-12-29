# Wpisy do plików wspólnych: `raport.mecz` v2

## `CLAUDE.md` (Key Architectural Decisions, po „Player profile, compare, match economy”)
- **Match screen** (`/matches/[matchId]`): `src/lib/match/overview.ts` (rounds from one team's view), `story.ts` (score after each round, the one fact in the header, the round opened first; only from the score, never a win chance) and `round-map.ts` (numbered kills on the radar, crop and spread) are pure, tested by `test:sides` / `test:findings`. The list and the map share one kill number; a player row opens `/report/<match>?player=`.
