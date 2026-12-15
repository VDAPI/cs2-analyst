# Dział UI (`ui`): stan

Wątek działu otwarty 2026-12-15 o 18:53 (czas PL), 7 minut przed twardym końcem 19:00, więc praca jeszcze nie ruszyła.
Kod aplikacji bez zmian.

Zakres działu (z `PODZIAL.md`): `ui.styl`, `ui.kit`, `ui.nawigacja`, `ui.landing`, `ui.mobile`, `ui.teksty`, `ui.puste`.
Pliki: `src/components/ui/`, `src/components/layout/`, `src/components/landing/`, `src/styles/`, `DESIGN.md`.

## Następne kroki (gdy właściciel wznowi; nic nie startuje samo)

1. `KARTA.md` działu wg `docs/zespol/_SZABLON-KARTY.md` (dyrektorzy styl/produkt/tech dopisują swoje części).
2. Runda 0 kalibracji (`docs/zespol/kalibracja/PLAN.md`): specjalista robi zrzuty 7 ekranów (lokalna baza z
   `npm run setup:local` albo seed E2E, Playwright `deviceScaleFactor: 2`) → `kalibracja/R00/karty.json` →
   `tools/review/build.py` → krytyk → strona ocen (artefakt 89aabfcd-f85c-46bb-acdf-ddff49d0c291, dopisywać karty).
3. Przewodnik stylu (`docs/zespol/styl/PLAN.md`): 3 specjalistów, każdy jeden kierunek (A studio taktyczne,
   B czysty esport, C tablica trenera), makieta HTML na tokenach z `globals.css`, 1280 + 360 px → krytyk (średnia ≥ 4/5)
   → strona ocen → wybór właściciela → `docs/zespol/styl/STYL.md`.
4. Dopiero po wyborze stylu: audyt `ui.kit`, `ui.nawigacja`, `ui.teksty` i reszta, kod po akceptacji właściciela.
