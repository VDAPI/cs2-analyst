# Drużyna R01: błędy i ustalenia (2026-12-22)

Bez zmian w `src/`. Szczegóły per funkcja: `audyt/<rzecz>.md`. (✔ = kierownik potwierdził w kodzie; reszta od specjalistów, część odtworzona na sztucznych rundach.)
Liczby z ekranów „dziś” pochodzą z seeda (symulowane dema), nie z prawdziwych meczów.

## Naprawić przed budową ekranów
1. **Fałszywe wejścia:** strefa bomby to koło 1100 u (`antistrat.ts:41,43,696`), obejmuje rampę, apps, jungle i con. Daje fałszywe „Rush”, „stack 3 na A”, złe tempo. Psuje rywali, foldery i mecz drużyny. Najważniejsze.
2. ✔ **Czas plantu = czas pierwszego wejścia** (`breakdown-text.ts:214,237`, `antistrat.ts:698`); granaty dostają zły zegar C4.
3. ✔ **`GrenadeEvent.throwPos` to pozycja w chwili wybuchu** (`demo-parser.ts:619`), dotyczy też replaya i `/grenades` → dział Parser.
4. ✔ **Data meczu = chwila analizy** (`demo-parser.ts:78`) → dział Parser.
5. Strony zamienione po dogrywce, liczone granaty i zabicia kolegów (`spot-stats.ts:35-40,57,80`).
6. Ustawienie z 3–4 żywych liczone jak pełne (`antistrat.ts:804`); pozycje i kotwica mieszają mapy (`:530,812,877`).
7. Retake liczy save i rundy bez żywych CT (✔ `stats.ts:233`, `antistrat.ts:842`); remisy znikają (`stats.ts:217`); zły force liczony do 5 razy (`tactics.ts:848`); nieświeże wersje (`load.ts:261`).

## Osobne poprawki
- ✔ „Na tablicę” zamienia strony (`play-to-board.tsx:42`).
- Tablica: zmiany w trakcie zapisu oznaczone jako zapisane (`tactic-board.tsx:191`), konfliktu nie da się nadpisać (`:175`), duże rysunki odrzucane.
- ✔ Gracz dołączający linkiem zostaje na liście „bez konta” (`api/teams/join/route.ts`); przekazanie drużyny osobie bez planu Team zabiera miejsca Pro (`billing/state.ts:156`) → razem z działem Konto.
- „Zapisz jako folder drużyny” otwiera pusty folder; to samo demo liczone dwa razy; paginacja gubi mapę; limit głębokości folderów do obejścia; licznik dem rywala nieświeży.
- Nazwy pozycji różne między ekranami („Bombsite B” / „B”); rywal nie używa stref z `/callouts` (`load.ts:379-381`).
- ✔ Brak `not-found.tsx`: białe angielskie 404 (np. `/team-analysis/team` bez parametrów) → dział UI.
- Mecz drużyny: rady „przeciw rywalowi” pokazują się przy własnej drużynie (`page.tsx:207`); na 360 px ucięty wybór składu; `round-card.tsx` nieużywany.

## Oceny krytyka
| Rzecz | v1 | Ostatnia |
|---|---|---|
| wejscie | 3,8 | 4,0 (v4; po drodze 3,2 i 3,6) |
| rywale | 3,4 | 4,2 |
| mecz | 3,6 | 4,2 |
| panel | 3,8 | 4,2 |
| ustawienia | 4,0 | 4,4 |
| utility | 3,2 | 4,0 |
| katy | 3,8 | 4,0 |
| foldery | 3,4 | 4,0 |
| sklad | 3,8 | 4,0 |
| tablica | 3,2 | 4,0 |

## Drobne uwagi krytyka na etap budowy
- mecz: nicki na mapie większe na 360 px, nazwa mapy w nagłówku. panel: usunąć chipy wyników w puli map.
- sklad (360 px): „Zaproś” słowem, rating w stałej kolumnie. tablica: kosz usuwa akcję, nie gracza; animować tylko canvas.
- foldery: „⋯” z polem 44×44. ustawienia: „RUNDY /28” w nagłówku. rywale: przyciski analizy mapy wyżej na telefonie.
