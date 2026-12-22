# Dział Parser i wydajność: stan (2026-12-22)

Audyt R01 zrobiony, kod aplikacji nietknięty. Na stronie ocen 7 kart w rundzie `parser-R01`, czekają na ocenę właściciela.
Wyniki i liczby: `R01/audyt.md`. Karty: `R01/karty.json`, obrazy generuje `R01/makiety/build.py` + `zrzuty.cjs`.

| Karta | Wersja | Krytyk | Polecane |
|---|---|---|---|
| `parser.predkosc` | v3 | 4,4 (v2) | poprawka, też stare mecze |
| `parser.runda` | v3 | 4,2 (v2) | poprawka |
| `parser.rating` | v3 | 4,2 (v2) | prawdziwy KAST |
| `parser.granaty` | v3 | 4,4 (v2) | poprawka, też stare mecze |
| `parser.wgrywanie` | v5 | 4,0 | A (spakowane + limit 60 min) |
| `parser.tryb` | v5 | 4,2 | A (szybciej, próbka jak dziś) |
| `parser.kolejka` | v3 | 4,0 | poprawka |

Po ocenie krytyka naniesione drobne uwagi. `parser.wgrywanie` i `parser.tryb` potrzebowały więcej niż jednej poprawki (wyjątek od `ZESPOL.md` §4, bo decyzję „szybkość czy dokładność” zamówił Prowadzący). `parser.wstecz` odpadła.

## Następne kroki (po ocenach)
1. Kolejność kodu: prędkość → runda i trener → rating → granaty → szybkość → kolejka → wgrywanie.
2. Po poprawce prędkości Analiza stroi progi od nowa; normy pro i ML dopiero po 1–2.
3. Z Konto ustalone: ekran uploadu ich, pliki spakowane i części nasze. Replay: 2 klatki/s w `replay-store.ts:137` po ich stronie.
