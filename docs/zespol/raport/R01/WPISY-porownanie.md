# Wpisy: raport.porownanie v1

- `src/components/match/info-popover.tsx` (i wersja w `components/ui`): dymek pilnuje krawędzi okna, nie kolumny treści.
  Przycisk (i) przy lewej krawędzi treści na ≥ 1024 px chowa dymek pod paskiem bocznym. Do poprawy: liczyć krawędź od
  najbliższego `main`. W Porównaniu przycisk stoi dalej od lewej, więc tam problemu nie ma.
- `CLAUDE.md`, sekcja „Key Architectural Decisions”: „Comparing two players: `src/lib/match/compare.ts` (pure, tested by
  `test:findings`): ratios summed over matches, a difference counts only past a 99% test, three groups (better / similar /
  not enough data); DB side in `src/app/(dashboard)/compare/load.ts`.”
- E2E: nowe wzorce zrzutów `porownanie` i `porownanie-graczy` (`npm run test:e2e:update-snapshots`).
