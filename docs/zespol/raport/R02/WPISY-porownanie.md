# Wpisy do plików wspólnych: porównanie v2

**CLAUDE.md**, „Player profile, compare, match economy”: zdanie o `/compare` zamienić na:
> `/compare`: `src/lib/match/compare.ts` (pure): ratios summed over matches, a difference counts only past a 99% test; `compareAxis` puts both players on the axis of everyone else in their matches (drawn by `NumberAxis`). The shared matches are `src/lib/match/duo.ts` (pure): what each did in every round, facts that only count what happened (carried rounds, first kill / death, trades, duels) and one trait per player; nothing there is a verdict.

**`src/app/(dashboard)/compare/load.ts`** (poza listą plików zlecenia, używa go tylko ten ekran i wybór graczy): `loadShared` zwraca rundy obu graczy, nowe `loadCrowd`, `loadCompareMatches` przyjmuje wiersze wielu graczy. `loadPlayers` bez zmian.

**`src/components/match/number-axis.tsx`**: drugi gracz jest teraz białą kropką nałożoną na `NumberAxis` w `pair-stats.tsx`. Czyściej byłoby dodać mu właściwość `rival?: number`; nie ruszałem, bo to plik działu `liczby`.

**`src/lib/utils/formatters.ts`**: `formatShortDate` zawsze daje polski miesiąc („24 gru”), także po angielsku.

**E2E**: wzorzec zrzutu `porownanie-graczy` (`e2e/screens/__screenshots__`) do odświeżenia w obrazie Playwright.
