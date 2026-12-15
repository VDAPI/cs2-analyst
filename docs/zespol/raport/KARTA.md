# Dział: Raport gracza (`raport`)

Wątek (kierownik): „Dział Raport: raport meczu gracza” · start 2026-12-15 · stan: audyt (faza 0, zaczęty)

## Cel
Gracz w 10 sekund widzi 3 najważniejsze rzeczy do poprawy z meczu; każdy błąd = moment w rundzie, klip 2D, jedna rada, porównanie z pro. Reszta pod (i).

## Stan obecny (audyt wstępny, bez zmian w kodzie)
- `/report/[matchId]`: page.tsx 228 linii, report-body.tsx 509, finding-card.tsx 158. Na wierzchu naraz: 6 kafli podsumowania, top issue, karta roli, tabela „Ty vs pro”, trener AI, lista FindingView (5 miejsc), linie norm. Za dużo bloków i tekstu na jednym ekranie (zgodne ze skargą właściciela).
- Do sprawdzenia w następnej sesji: zrzuty desktop 1280 / mobile 360, liczba słów na wierzchu, które bloki dublują się z /mechanics, /economy, /compare, /players.
- Kandydaci do cięcia/schowania pod (i): opis kategorii przy każdej karcie, powtórzone normy rang przy każdej metryce, długie rady (jedno zdanie max).

## Rzeczy (specjaliści, po jednym na rzecz)
| Id | Rola | Pliki | Wersja | Ocena | Stan |
|---|---|---|---|---|---|
| `raport.gora` | specjalista | `report/[matchId]/report-body.tsx` (góra) | – | – | audyt |
| `raport.bledy` | specjalista | `report/[matchId]/finding-card.tsx`, `src/lib/findings/view.ts` | – | – | audyt |
| `raport.mechanika` | specjalista | `(dashboard)/mechanics/` | – | – | czeka |
| `raport.ekonomia` | specjalista | `(dashboard)/economy/` | – | – | czeka |
| `raport.tablica` | specjalista | tabela wyników i rundy | – | – | czeka |
| `raport.porownanie` | specjalista | `(dashboard)/compare/` | – | – | czeka |
| `raport.gracz` | specjalista | `(dashboard)/players/` | – | – | czeka |
| krytyk | krytyk | tylko czyta | – | – | – |

## Wznowienie
1. Zrzuty obecnego raportu (360 i 1280) → karty audytu na stronę ocen (slug w `docs/zespol/STRONA.md`), dopisywać, nie nadpisywać.
2. Poczekać na przewodnik stylu działu UI (`docs/zespol/styl/`), nie dublować.
3. Dla `raport.gora` i `raport.bledy`: warianty A/B/C → krytyk (≥4/5) → strona → decyzja właściciela. Kod dopiero po akceptacji.
