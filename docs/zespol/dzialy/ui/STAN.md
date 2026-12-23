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
- **Przegląd całej aplikacji po przebudowie** (PR 95, 99, 103, karty `ui-R02`): wygrana na limonkowo, przegrana neutralnie;
  jedna lista meczów (`src/components/tools/`: `ToolScreen`, `MatchRows`) w Replayu, Raporcie, Ekonomii, Granatach i Heatmapach;
  lista graczy (`src/lib/progress/player-list.ts`). Krytyk 4,0.

## Następne kroki
1. Listy narzędzi czytają do 1000 meczów z graczami, żeby pokazać 15 (`allHeatMatches`): przy dużych bibliotekach czytać najpierw same nagłówki.
2. Wspólny `Select`, pasek statystyk dzielony liniami zamiast ramek (`StatCard`), nagłówki stron publicznych (cennik, regulamin).
3. Gdy własna kopia dema nie ma replayu, a kopia kolegi ma, Replay pokazuje „Brak replayu”.
4. `MomentMap` na Nuke i Vertigo bez podpisu „▼ Dół” (zgłosiły Mapy, PR 104): miejsce daje `floorLabelAt` z `src/lib/canvas/radar.ts`,
   tekst `calloutMap.lower`. W aplikacji mapę tę pokazują Porady (`training/advice-board.tsx`, zbliżenie), więc podpis tylko, gdy mieści się w kadrze.

## Wzorce zrzutów
`--update-snapshots` pomija różnice poniżej 2%, więc po zmianie menu trzeba `--update-snapshots=all`. Bez `--no-deps`,
chyba że dodasz `--project=setup --workers=1` (inaczej testy ruszają przed zalogowaniem).

## Jak zrobić zrzuty w chmurze
Lokalny Postgres 16 i Redis, `.env` z `NEXTAUTH_URL=http://localhost:3000`, `npm ci`, `npm run setup:local`, `npm run build`,
`npx next start -p 3000`, konto test@cs2analyst.local. Playwright globalny: `NODE_PATH=$(npm root -g)`.

## Rzadki błąd hydratacji (React #418) i inne id z `useId`

Zgłosiły Raport i Drużyna: 2 na ok. 2550 wejść, zapala E2E. Najpewniej to błędy Reacta wbudowanego w Next 15.5.31 (19.2.0-canary-0bdb9206), nie nasz kod. Gdy plik JS dochodzi w trakcie hydratacji, React powtarza element i:

- `resetWorkInProgress` gubi flagę Forked, więc `useId` daje inne id niż serwer (powtórzone: 8 z 840 wejść przy losowo opóźnianych plikach JS, 0 z 84 bez opóźnień). Skutek: tylko ostrzeżenie w dev, przycisk i dymek trzymają to samo id z serwera.
- `replayBeginWork` nie cofa wskaźnika hydratacji dla elementu HTML, co pasuje do #418 (tego błędu nie udało się wywołać: 0 z 840). Skutek dla gracza: strona rysuje się od nowa w przeglądarce.

React w Next 16.5.3 ma obie poprawki (porównanie kodu, nie sprawdzone uruchomieniem). 15.5.31 to ostatnie 15.x, więc naprawa = przejście na Next 16: osobna praca agenta technicznego. Do tego czasu nie szukać przyczyny w ekranach.
