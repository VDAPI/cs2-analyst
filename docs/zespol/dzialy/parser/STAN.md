# Dział Parser i wydajność: stan (2026-12-15, 19:00 PL)

Wątek „Dział Parser: dane z dem” otwarty 18:53 PL, 7 minut przed twardym końcem. Zrobione tylko to:
karta startowa i plan audytu. **Nie ma jeszcze audytu, zrzutów ani kart na stronie ocen.** Kod aplikacji nietknięty.

## Pliki działu (linie, main 2026-12-15)
- `src/lib/parsers/demo-parser.ts` 1092 (największy, kandydat do podziału)
- `src/lib/parsers/fixture-demo.ts` 801 (fikstura E2E, musi zostać wierna demoparser2)
- `src/lib/parsers/persist-demo.ts` 481, `replay-data.ts` 371, `load-parser.ts` 136, `event-prefetch.ts` 132, `backfill-replay.ts` 118, `persist-replay.ts` 88
- `src/lib/replay/round-ticks.ts` 423 (format blobu, `REPLAY_FORMAT_VERSION`)
- `src/lib/storage/r2.ts` 253, `demo-store.ts` 150
- `workers/demo-parser.worker.ts` 319, `workers/faceit-demo-download.worker.ts` 240
- `scripts/bench-parse.ts`

## Specjaliści (każdy jedna rzecz, wg PODZIAL.md)
1. `parser.poprawnosc`: zgodność danych z grą (wynik, strony per runda, ekonomia, zabójstwa, obrażenia od granatów) na prawdziwych demach FACEIT/Premier; `npm run test:e2e-demo -- <plik>`.
2. `parser.szybkosc`: czas i pamięć analizy (`npm run bench:parse`), budżet do ustalenia z dyrektorem tech.
3. `parser.kolejka`: kolejka BullMQ, status dla gracza, ponowienia, zawieszone analizy.
4. `parser.dane`: przechowywanie i usuwanie dem, rozmiar danych replay w bazie.
+ krytyk (rubryka `docs/ZESPOL.md` §5, średnia ≥ 4/5).

## Audyt (faza 0, bez zmian w kodzie), następne kroki
1. Potrzebne 3–5 prawdziwych dem właściciela (FACEIT, Premier, dogrywka, surrender) na PC (`D:\Dev\cs2-analyst`, `DEMO_RETENTION=keep`).
2. Każdy specjalista: pomiar + lista problemów → karta A/B/C z rekomendacją i diagramem (np. wykres czasu kroków z `[persist-demo] timings`) na stronie ocen (slug 89aabfcd-…, `docs/zespol/STRONA.md`).
3. Krytyk przed właścicielem; kod dopiero po akceptacji; pliki wspólne przez WPISY.md.

## Pierwsze pytanie do właściciela przy wznowieniu
Ile trwa teraz analiza jednego dema u Ciebie i co jest ważniejsze: szybciej, czy dokładniej (więcej danych do replay 2D)?
