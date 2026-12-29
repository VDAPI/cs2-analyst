# Wpisy do plików wspólnych: profil v3

**CLAUDE.md**, „Player profile, compare, match economy”: po zdaniu o `player-history.ts` dodać:
> The overview's look is pure code too: `player-portrait.ts` (role per side, CT vs T, place among the ten players of each match) and `player-places.ts` (places by kills minus deaths, `placeLabels` for the radar; a single duel has no row of its own, unnamed spots are a group). A place is coloured only when `spotVerdict` and its own balance agree. The first tile names a cause from 2 situations up, else the weaker side when `weakerSide` (the comparison's 99% test) says so, else the count.

**`src/components/match/match-numbers.tsx`** (rzecz `mechanika`): z liczby do meczu, w którym wypadła najgorzej.
- Nowa właściwość `worstOf?: (metric: string) => { href: string; label: string } | null`, przekazana przez `RowProps` do `Line`.
- W `Line`, gdy nie ma `source`, w miejscu `MomentsLink`: link `label` („Mirage 21.12 · 8%”) z ikoną strzałki, ten sam styl.
- Dane są gotowe: `worstMatches()` w `src/lib/findings/player-history.ts` (indeks meczu, wartość, ekran: strzelanie i celowanie `/mechanics/<mecz>?player=`, reszta `/report/<mecz>?player=`).
- Dziś to samo pokazuje pasek pod panelem (`weakest` w `players/[steamId]/overview.tsx`, tylko trzy najsłabsze liczby). Po dodaniu właściwości pasek usunąć, a w `overview.tsx` zamienić `weakest` na tę funkcję.

**`src/lib/findings/numbers.ts`** (drobiazg typów): `numbersInMatch` czyta z sytuacji tylko `key`, `causes`, `costly`; typ `Pick<Situation, …>` usunąłby rzutowanie `as Situation[]` w `overview.tsx`.

**E2E**: wzorzec zrzutu ekranu `gracz` (`e2e/screens/__screenshots__`) trzeba odświeżyć w obrazie Playwright. Testy `player.spec.ts` i `match.spec.ts` pasują bez zmian.
