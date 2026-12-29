# Wpisy do plików wspólnych: porównanie v3

**CLAUDE.md**, „Player profile, compare, match economy”: zdanie o `/compare` zamienić na:
> `/compare`: `src/lib/match/compare.ts` (pure): ratios summed over matches, a difference counts only past a 99% test; `compareAxis` puts both players on the axis of everyone else in their matches (drawn by `NumberAxis`). The shared matches are `src/lib/match/duo.ts` (pure): what each did in every round, facts that only count what happened (carried rounds, first kill / death, trades, duels) with how many of those rounds were won, and `summarizeDuo` (one headline: their duels, else the most lopsided fact, else none; a split counts only past `LEAD_TILT`); nothing there is a verdict.

**`src/app/(dashboard)/compare/load.ts`** (poza listą plików zlecenia, używa go tylko ten ekran i wybór graczy): `loadShared` zwraca rundy obu graczy, nowe `loadCrowd`, `loadCompareMatches` przyjmuje wiersze wielu graczy. `loadPlayers` bez zmian.

**Po scaleniu z `mechanika-v3`** (zmienia `NumberAxis` i `AxisLegend`), w `pair-stats.tsx`: skasować białą kropkę nakładaną w `Line` i podać `rival={axis.rival}` do `NumberAxis`; w legendzie skasować ręczną kropkę drugiego gracza i „w prawo lepiej”, podać `rival={second}` do `AxisLegend`; usunąć klucz `direction` z `porownanie.ts` (pl, en). Bez tego działa, ale „w prawo lepiej” jest dwa razy.

**E2E**: wzorzec zrzutu `porownanie-graczy` (`e2e/screens/__screenshots__`) do odświeżenia w obrazie Playwright.
