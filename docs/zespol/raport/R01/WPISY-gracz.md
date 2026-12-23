# Wpisy do plików wspólnych: raport.gracz v1

- `src/lib/team/spot-stats.ts` (dział Drużyna): `playerSpotStats` i funkcje używane tylko przez nią nie mają już wywołań, do usunięcia. `spotVerdict` zostaje. Stara funkcja zakładała połowy MR12 i gubiła rundy z dogrywki; nowe liczenie jest w `players/[steamId]/load.ts` + `positionRows`.
- Zrzuty wzorcowe E2E: `gracz` (1280 i 360) do odświeżenia przy scalaniu.
- `src/lib/utils/formatters.ts`, `weaponDisplayName`: `m4a1` to w demie M4A4 (M4A1-S ma kod `m4a1_silencer`), a dziś pokazuje „M4A1-S”; brakuje też `galilar`. Profil omija to przez `WEAPON_LABEL`; inne ekrany dalej mają błąd.
- `CLAUDE.md`, sekcja decyzji: „Player profile (`/players/[steamId]`): the overview reads stored `Finding` rows of the last 10 matches in one query and never recomputes them in the request; a match with an old findings stamp gets a dot and at most one per visit is rebuilt after the response (`refreshOneStale` in `load.ts`). Pure logic: `src/lib/findings/player-history.ts`. Other sections are `?tab=` and load only when open.”
