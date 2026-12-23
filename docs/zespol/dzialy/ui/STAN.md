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

## Następne kroki
1. Menu i rama aplikacji w stylu A (mniej pozycji, martwe pole szukania w `Topbar`).
2. Zestaw `ui/` w stylu A: `Card`, `PageHeader`, `StatCard`, `EmptyState` (cienkie linie zamiast kart).
3. Strona główna. 4. Teksty, puste stany, 360 px. Po każdym: krytyk, karta na stronie ocen, nowe wzorce zrzutów E2E.

## Jak zrobić zrzuty w chmurze
Lokalny Postgres 16 i Redis, `.env` z `NEXTAUTH_URL=http://localhost:3000`, `npm ci`, `npm run setup:local`, `npm run build`,
`npx next start -p 3000`, konto test@cs2analyst.local. Playwright globalny: `NODE_PATH=$(npm root -g)`.
