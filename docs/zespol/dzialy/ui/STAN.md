# Dział UI (`ui`): stan

Stan na 2026-12-23. Styl A wybrany, właściciel kazał budować bez czekania na karty.

Zakres (z `PODZIAL.md`): `ui.styl`, `ui.kit`, `ui.nawigacja`, `ui.landing`, `ui.mobile`, `ui.teksty`, `ui.puste`.
Pliki: `src/components/ui/`, `src/components/layout/`, `src/components/landing/`, `src/styles/`, `DESIGN.md`.

## Zrobione
- **Runda 0** (`docs/zespol/kalibracja/R00/`): 7 obecnych ekranów na stronie ocen, uwagi krytyka w `krytyk.md`.
- **Styl R01** (`docs/zespol/styl/R01/`): kierunki A, B, C (v3, krytyk 4,0 każdy), ten sam mecz z `wspolne/dane.json`,
  działające makiety `a|b|c/makieta.html`, uwagi w `krytyk.md`. Rekomendacja: A jako baza.

- **Styl A** (`docs/zespol/styl/STYL.md`, makieta v6 w `styl/R02/a/`): zwijane sekcje, podgląd rundy, wejście do replayu 2D.
- **Wspólne klocki**: `src/components/studio/`, `src/lib/studio/` (test `npm run test:studio`), `InfoPopover` i `LinkTabs`
  w `src/components/ui/`. Przykład użycia: `styl/R02/przyklad.tsx`.
- **Menu, zestaw ui, strona główna** (PR 89, karty `ui-R01`, uwagi krytyka w `dzialy/ui/R01/krytyk.md`).

## Następne kroki
1. Menu maleje razem z działami: `/queue`, `/library` usuwa Konto, `/progress`, `/coach`, `/pro` Trener, `/team-analysis` Drużyna.
   Pozycję usuwa się dopiero razem z przekierowaniem starego adresu.
2. Wspólny `Select`, pasek statystyk dzielony liniami zamiast ramek (`StatCard`), nagłówki stron publicznych (cennik, regulamin).
3. Po przebudowie ekranów przez działy: przegląd tekstów, pustych stanów i 360 px.

## Wzorce zrzutów
`--update-snapshots` pomija różnice poniżej 2%, więc po zmianie menu trzeba `--update-snapshots=all`. Bez `--no-deps`,
chyba że dodasz `--project=setup --workers=1` (inaczej testy ruszają przed zalogowaniem).

## Jak zrobić zrzuty w chmurze
Lokalny Postgres 16 i Redis, `.env` z `NEXTAUTH_URL=http://localhost:3000`, `npm ci`, `npm run setup:local`, `npm run build`,
`npx next start -p 3000`, konto test@cs2analyst.local. Playwright globalny: `NODE_PATH=$(npm root -g)`.
