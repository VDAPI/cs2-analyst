# Runda 0: kalibracja gustu (plan)

Cel: właściciel ocenia 6 istniejących ekranów takimi, jakie są; oceny i notatki dają pierwsze reguły `GUST.md`
i punkt odniesienia dla działów. Bez zmian w kodzie.

| Id | Ekran | Dział | Zrzuty |
|---|---|---|---|
| `kalibracja.raport` | `/report/<id>` raport meczu | raport | 1280 + 360 px, góra i karta błędu |
| `kalibracja.replay` | `/replay/<id>` replay 2D | replay | 1280 px w trakcie rundy |
| `kalibracja.druzyna` | `/matches/<id>/team` analiza drużyny | druzyna | 1280 px |
| `kalibracja.lista` | `/matches` lista meczów + historia FACEIT | konto | 1280 + 360 px |
| `kalibracja.trener` | `/coach` plan tygodnia | trener | 1280 px |
| `kalibracja.landing` | `/` strona główna | ui | 1280 + 360 px |
| `kalibracja.ml` | wykres szansy wygranej w raporcie / replay | ml | 1280 px |

Jak: lokalna baza z `npm run setup:local` (konto testowe, 3 przykładowe analizy) albo seed E2E, zrzuty Playwright
(`deviceScaleFactor: 2`) do `docs/zespol/kalibracja/R00/img/`, `karty.json` jak w `tools/review/przyklad/`,
`build.py`, publikacja na stronie ocen. Krytyk ocenia też (dla porównania z oceną właściciela).
