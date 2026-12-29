# Dział Integracje: stan (2026-12-23)

**Decyzje właściciela (2026-12-23, głosowo): naprawy = tak, Discord = B, dodawanie meczów = B, scouting = B.**
Budowa: 1. sześć napraw (PR 74) i 2. Discord B (PR 79) są na main; 3. scouting B i 4. „Dodaj mecze” B idą jednym PR.
Krytyk: Discord v3 4,4; scouting v3 3,8, trzy ostatnie uwagi poprawione po ocenie; „Dodaj mecze” v2 4,0, uwagi poprawione po ocenie.

Zostaje po scaleniu: dział Konto usuwa historię FACEIT z `/matches` (`faceit-history-picker`, `faceit-download-button`,
`faceit-sync-trigger`) i przebudowuje zakładkę Plik; dział UI zmienia menu („Dodaj mecze”, bez „Premier”).
Nie sprawdzone na żywym API FACEIT: pola `Match Id` i `Sniper Kill Rate` (bez nich wiersz się nie pokazuje).

**Runda R04 (29.12.2026, próg 4,5): Scouting v24.** Mocniejsze rady w równym lobby bez dem: z kim nie walczyć solo (ELO), pod kogo grać,
z kim szukać walk. Każda rada przechodzi próg większy niż przypadek i jeden rywal dostaje jedno polecenie. Krytyk: v17 4,0, v18 4,2, v19 4,0,
v20 4,4, v21 4,2, v22 4,4, v23 4,4 (próg nieosiągnięty: „wykonanie” powyżej 4 krytyk da dopiero po próbie na żywym lobby). Jego dwa ostatnie błędy
poprawione w v24, bez ponownej oceny. Na żywym lobby sprawdzić: pola „Total Entry…”, „Total Sniper Kills”, „Total … with extended stats”,
nazwy stanów pokoju, czy i kiedy jest `voting.map.pick`. Pomysł na później: gdzie rywale grają na T.

**Runda R03 (24.12.2026, próg krytyka 4,5): Scouting v16.** Plan na przypisaną mapę (do 5 rad, każda z liczbą), mapa Waszych
pojedynków i pozycji rywali na CT, porównanie K/D obu składów, gdy nie ma dem. Krytyk: v1 3,6, v5-v15 od 4,1 do 4,3, v16 4,3
(próg nieosiągnięty; po ocenie v16 jeszcze poprawki, karta `integracje-R03`). Do sprawdzenia na żywym lobby (ok. 29.12): skala `Entry Rate` i `Sniper Kill Rate` (`share()` w
`analysis.ts`), nazwy stanów pokoju, czy premium podaje mapę w `voting.map.pick`. Pomysł na później: gdzie rywale grają na T.

Runda R01 (audyt, faza 0) gotowa i na stronie ocen (`docs/zespol/STRONA.md`). 

| Karta | Krytyk | Rekomendacja |
|---|---|---|
| `integracje.import` v3 (FACEIT + Premier + plik) | 4,0 | B: jeden ekran „Dodaj mecze” |
| `integracje.scouting` v3 | 4,0 | B: co grają rywale + „Zapisz rywala” |
| `integracje.discord` v3 (krytyk ocenił v2, potem poprawki z jego listy) | 4,2 | B: wiadomość na kanał drużyny |
| `integracje.naprawy` v3 (6 błędów) | 4,4 | zgoda = ocena 80+ |

Pliki: `R01/audyt-*.md` (ustalenia z plik:linia i korekty), `R01/makiety/makiety.html` (`#import|scouting|discord-abc|b`), `R01/karty.json`.
Poza działem: „Peak for FACEIT” (`extension/`, `cloudflare/`).

## Po wyborze właściciela
1. Odczytać oceny: baza strony, kolekcja `oceny`, runda `integracje-R01`; reguły dopisać do `GUST.md`.
2. Zadania specjalistów wg wybranych wariantów; pliki wspólne przez WPISY.

## Do briefu budowy (uwagi krytyka)
- Import: domyślny jest stan bez klucza Downloads API; na 360 px jeden przycisk w wierszu, drugi pod „⋯”; „Wynik ▾” zamiast dwóch chipów.
- Import: przekierowania `/premier`, `/upload?faceit=`, `/upload?steam=`, `/matches?select=…#faceit-history` (rozszerzenie) z zaznaczonym meczem. „Od Oli” → `/matches/<id>/team` (raport dałby 404).
- Scouting: próg i ekran na tej samej mierze (surowy winrate), minimalna liczba meczów, wszystkie dzisiejsze dane zostają pod „▸”.
- Scouting: przed „razem 4/5” sprawdzić na żywym API, czy `games/cs2/stats` zwraca id meczu.
- Naprawy: wynik CT:T jest też w liście `/matches` (`matches/page.tsx`); sync do 100 meczów z timeoutem, 429 i małą równoległością.
- FACEIT podaje rundy w `detailed_results`, a `results.score` bywa liczbą wygranych map; `factionScore` bierze rundy, gdy mapa jest jedna. Na żywym API jeszcze nie sprawdzone.
- Discord: jedna wiadomość wg `demoKey`; przyciski w webhooku do sprawdzenia, zapasowo linki; krótkie nazwy błędów PL/EN.
