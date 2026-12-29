# Wpisy: raport.liczby v2

## Teksty do usunięcia (nikt ich już nie czyta, PL i EN)
- `raport/{pl,en}/gora.ts`: `numbers.far`, `numbers.near`, `numbers.info`, `numbers.all`, `numbers.few`, `numbers.sample`, `pro.info`. Zostaje `numbers.title`.
- `raport/{pl,en}/gracz.ts`: `vsPro`.

## CLAUDE.md
- „Mechanics stats…”: zdanie o `mechanics-view.ts` zamień na: „The screen is laid out by `src/lib/findings/mechanics-view.ts` (pure): every metric stands on the axis of this match's ten players, `spotlight` is the one number of the first screen, `weaponRows` judges a weapon only from `MIN_SHOTS` shots; "better / worse than pros" needs `canJudge`.”
- „Findings and the report”: „The numbers next to pro (`numbers.ts`, drawn by `ProNumbers`)…” zamień na: „The player's numbers are compared with the other players of the same match (`src/lib/findings/numbers.ts`, drawn by `MatchNumbers`; the profile uses the other players of the last matches): a place is coloured only when the gap clears the noise (`standsOut`). Pro values appear only when measured (`measuredNorm`, `source: "pro"`), never the estimates from `reference.ts`.”

## docs/zespol/raport/KARTA.md
- „Raport i profil biorą liczby na tle pro z jednego komponentu (`ProNumbers`)” → „Raport, mechanika i profil biorą liczby na tle meczu z `numbers.ts` i jednej osi (`NumberAxis`); pro tylko zmierzone”.

## Miejsca, gdzie szacunki „≈” jeszcze są
- `players/[steamId]/overview.tsx`: `rateRows` / `proLabel` (rzecz `profil`).
- `src/components/training/advice-board.tsx` (Porady, inny dział).
