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

Przyczyna (znalazł dział Raport, potwierdzone zapisem z Reacta): `replayBeginWork` w Reakcie z Next 15.5.31. Next dzieli dane strony
na kawałki; gdy JS jest już w pamięci przeglądarki, hydratacja wyprzedza dane. Zwykły element (div, tr), którego **bezpośrednie dziecko**
z serwera jeszcze nie doszło, jest liczony drugi raz od złego miejsca. Skutek dla gracza: strona rysuje się od nowa, zwykle niezauważalnie.

- **Obejście:** we wspólnym komponencie klienckim dzieci z serwera wchodzą do elementu przez `<Fragment key="…">{children}</Fragment>`.
  Klucz jest konieczny. Zrobione w `Panel`, `Studio`, `StudioColumns`; w `LeadRow` (mechanika) dział Raport, PR 117.
- **Pomiar na mechanice** (powtórne wejścia, build produkcyjny): 5-11 błędów na 1000 bez poprawek, 5-7 z samym `Panel`, 0 na 1000 z `Panel` i `LeadRow`.
- Drużyna, mecz drużyny, mapa drużyny, trening, Ty vs pro, granaty, heatmapy: 0 na 220 wejść każdy. Ekran rywala: 0 błędów, ale
  raz policzony drugi raz nagłówek (`div.ml-auto`), więc może tam kiedyś wystąpić.
- Skrypt: `/mnt/project-files/raport/react418/powtorz.js`. Miejsce pokazuje dopisek w `replaySuspendedUnitOfWork` (case 5) w
  `next/dist/compiled/react-dom/cjs/react-dom-client.production.js`; po zmianie w `node_modules` trzeba usunąć `.next`, inaczej build jej nie widzi.
- `resetWorkInProgress` gubi też flagę Forked, więc `useId` czasem daje inne id niż serwer: tylko ostrzeżenie w dev.

Pełna naprawa to Next 16 (ma obie poprawki, sprawdzone tylko w kodzie): osobna praca agenta technicznego.
