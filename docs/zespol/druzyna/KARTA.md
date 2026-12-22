# Dział: Analiza drużyny (`druzyna`)

Wątek (kierownik): „Dział Drużyna: analiza zespołu” · start 2026-12-15 · stan: audyt R01 gotowy (2026-12-22), czeka na oceny właściciela

## Cel (1–3 zdania)
Drużyna w jednym miejscu widzi swoje rundy, ustawienia CT, utility i błędy zespołu, a trener przygotowuje anti-strat na rywala.
To główny powód zakupu planu Team.

## Stan obecny (audyt, bez zmian w kodzie) 
Dwa równoległe wejścia do tego samego tematu (do scalenia, decyzja właściciela):
- `/team/*` (S17): drużyna, ustawienia, tablice taktyk, rywale + anti-strat, dołączanie kodem — 8 stron, 1212 linii.
- `/team-analysis/*` (PR #43–51): foldery, analiza całej drużyny — 4 pliki, 420 linii.
- `/matches/[matchId]/team`: analiza meczu drużyny (Split/Exec, ustawienia CT, utility skąd→dokąd) — 388 linii.
- Logika: `src/lib/team/` 16 plików, 3808 linii; komponenty: `components/team` 1713 + `components/team-analysis` 851 linii.

Pełny audyt i lista błędów: `R01/AUDYT.md`, per funkcja `R01/audyt/`.

## Rzeczy (runda `druzyna-R01` na stronie ocen, wszędzie polecamy A)
| Id | Wersja | Krytyk | Stan |
|---|---|---|---|
| `druzyna.wejscie` | v5 | 4,0 | makieta, czeka na ocenę (decyzja A/B/C) |
| `druzyna.rywale` | v2 | 4,2 | makieta, czeka na ocenę |
| `druzyna.mecz` | v2 | 4,2 | makieta, czeka na ocenę |
| `druzyna.panel` | v2 | 4,2 | makieta, czeka na ocenę |
| `druzyna.ustawienia` | v2 | 4,4 | makieta, czeka na ocenę |
| `druzyna.utility` | v3 | 4,0 | makieta, czeka na ocenę |
| `druzyna.katy` | v3 | 4,0 | makieta, czeka na ocenę |
| `druzyna.foldery` | v2 | 4,0 | makieta, czeka na ocenę |
| `druzyna.sklad` | v2 | 4,0 | makieta, czeka na ocenę |
| `druzyna.tablica` | v2 | 4,0 | makieta, czeka na ocenę |

Makiety (HTML) i wspólny zestaw: `R01/makiety/` (zrzut: skopiuj `makiety/` poza repo, np. do `/tmp`, i tam `node kit/shot.cjs <plik.html>`; w repo łapie zły Playwright). Liczby i nazwy przykładowe.

## Decyzje właściciela
1. Gdzie mają być rywale: A jedno wejście (polecamy), B dwa wejścia, C przełącznik drużyny. Reszta kart zakłada A.
2. Foldery widoczne dla całej drużyny (dziś prywatne).
3. Miejsca w planie Team (dziś 5): decyzja na karcie `konto.cennik` (propozycja 7).
4. Scouting z pokoju FACEIT: decyzja na karcie `integracje.scouting`.

## Dalej (po ocenach)
1. Oceny z bazy strony → `R01/oceny.json`; rzeczy < 80 poprawka.
2. Najpierw błędy z `R01/AUDYT.md` „Naprawić przed budową” (3 i 4 robi Parser), z testami i podbiciem `ANTISTRAT_VERSION`.
3. Potem ekrany: rywale i mecz, potem panel, ustawienia, utility, katy, foldery, skład, tablica.

Kod dopiero po akceptacji właściciela.
