# Wpisy do plików wspólnych: profil v2

**CLAUDE.md**, „Player profile, compare, match economy”: po zdaniu o `player-history.ts` dodać:
> The overview's look is pure code too: `player-portrait.ts` (role per side, CT vs T, place among the ten players of each match) and `player-places.ts` (places by kills minus deaths; dots only for the picked place). A place is coloured only when `spotVerdict` and its own balance agree.

**`src/components/charts/`**: `WeaponBarChart` (`weapon-bar-chart.tsx` i wpis w `lazy-charts.tsx`) nie ma już użyć. Do usunięcia, jeśli nikt inny go nie bierze.

**E2E**: wzorzec zrzutu ekranu `gracz` (`e2e/screens/__screenshots__`) trzeba odświeżyć w obrazie Playwright. Testy `player.spec.ts` i `match.spec.ts` pasują bez zmian.

**Scalanie z `liczby`** (`players/[steamId]/overview.tsx`): panel `gracz.pro` ma u mnie pełną szerokość.
- `ProNumbers` zamienić na `MatchNumbers` bez `stacked`.
- `loadOthersInMatches(...)` dopisać do `Promise.all` w `overview.tsx`.
- Resztę pliku brać z tej gałęzi.
