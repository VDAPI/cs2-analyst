# Dział: Analiza drużyny (`druzyna`)

Wątek (kierownik): „Dział Drużyna: analiza zespołu” · start 2026-12-15 · stan: audyt (start 18:53, przerwany o 19:00)

## Cel (1–3 zdania)
Drużyna w jednym miejscu widzi swoje rundy, ustawienia CT, utility i błędy zespołu, a trener przygotowuje anti-strat na rywala.
To główny powód zakupu planu Team.

## Stan obecny (audyt, bez zmian w kodzie) — wstępny, tylko inwentarz
Dwa równoległe wejścia do tego samego tematu (do scalenia, decyzja właściciela):
- `/team/*` (S17): drużyna, ustawienia, tablice taktyk, rywale + anti-strat, dołączanie kodem — 8 stron, 1212 linii.
- `/team-analysis/*` (PR #43–51): foldery, analiza całej drużyny — 4 pliki, 420 linii.
- `/matches/[matchId]/team`: analiza meczu drużyny (Split/Exec, ustawienia CT, utility skąd→dokąd) — 388 linii.
- Logika: `src/lib/team/` 16 plików, 3808 linii; komponenty: `components/team` 1713 + `components/team-analysis` 851 linii.

Do sprawdzenia w audycie (zrzuty 1280 i 360 px): ile tekstu na wierzchu, duplikaty statystyk między /team a /team-analysis,
czy foldery/paginacja/kąty z planu zatwierdzonego 2026-10-25 są skończone, czytelność tabel na telefonie.

## Rzeczy (specjaliści, po jednej rzeczy; jeszcze nie wystartowały)
| Id | Rola (agent) | Pliki (tylko te rusza) | Wersja | Ostatnia ocena | Stan |
|---|---|---|---|---|---|
| `druzyna.panel` | specjalista | `team/[teamId]/page.tsx`, `lib/team/stats.ts` | – | – | czeka na audyt |
| `druzyna.mecz` | specjalista | `matches/[matchId]/team/` | – | – | czeka na audyt |
| `druzyna.ustawienia` | specjalista | komponenty ustawień CT | – | – | czeka na audyt |
| `druzyna.utility` | specjalista | komponenty utility drużyny | – | – | czeka na audyt |
| `druzyna.foldery` | specjalista | `team-analysis/` | – | – | czeka na audyt |
| `druzyna.sklad` | specjalista | `team/[teamId]/settings`, `team/join`, `lib/team/roster.ts` | – | – | czeka na audyt |
| `druzyna.rywale` | specjalista | `team/[teamId]/rivals`, `lib/team/antistrat.ts` | – | – | czeka na audyt |
| `druzyna.tablica` | specjalista | `team/[teamId]/boards`, `lib/team/board.ts` | – | – | czeka na audyt |
| `druzyna.katy` | specjalista | nowe pliki w `lib/team/` | – | – | czeka na audyt |
| krytyk | krytyk | tylko czyta | – | – | – |

## Wznowienie
1. Zrzuty wszystkich ekranów działu (desktop 1280 + mobile 360) na danych z seeda.
2. Audyt per rzecz → karty z wariantami A/B/C na stronie ocen (`docs/zespol/STRONA.md`), makiety w Violet Lime.
3. Pierwsza decyzja dla właściciela: scalić `/team` i `/team-analysis` w jedno wejście „Drużyna”?

Kod dopiero po akceptacji właściciela.
