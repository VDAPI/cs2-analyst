# Krytyk, v2 (próg: średnia ≥ 4 i nic < 3)
| rzecz | A | B | C |
|---|---|---|---|
| callouty | 4,0 | 3,4 odpada | 4,0 |
| radary | 4,4 | 3,4 odpada | 3,6 |
| heatmapy | 4,2 | 3,8 | 3,4 |
| granaty | 4,2 | 3,6 | 4,0 (filtr w A) |
| lineupy | 3,6 | 3,8 (wykonanie 2) | 3,8 |

## Do v3
Wspólne: jeden radar na wszystkich makietach (`kit.js` rysuje teraz domyślnie cichy radar z radary A; `alpha`/`filter` są ignorowane, przygaszenie przez `dim`). Typ granatu = ikona wszędzie (jak w granatach), nie kolorowa kropka.
**callouty** A: „Ukryta Stairs” a mapa pokazuje Stairs → inny przykład albo wyszarz; grubszy obrys i duże nazwy 5 pozycji jak w C; 360 znacznik „przykład”. C: główny stan = `1mecz` (bez werdyktu), „Do poprawy” jako drugi stan; pomarańcz myli się ze stroną T → wypełnienie neutralne, zostaje przerywany obrys i numer; 360 „Con 2”, „Window 2” w swoich polach. Audyt: liczby z wielu meczów z zapisanych wyników (`team/antistrat.ts:801`), nie z dekodowania przy wejściu.
**radary** A: „góra 3 2 / dół 2 3” dopisać co liczy (ikona gracza); porównanie dziś/nowy jedno duże na Nuke, Cache albo Anubis; audyt: 3 kroki: styl → poziomy i `z` w API → kadr i 2048 po pomiarze na telefonie; odświeżenie zrzutów E2E.
**heatmapy** A: przedział 90–95% zamiast 80%; strzępy Underpass wokół Short bez podpisu → tylko największy kawałek; audyt: maska stref liczona raz na mapę, cache, bez ctx.filter. B: rywal to T = żółty, nie czerwony; „Mid 9 z 41” bez „najgroźniejsza”; pokaż jako widok po kliknięciu strefy w A.
**granaty** A: 360 „Filtry ▾”; HE działa od ≥ 20 HP, przelicz; wiązki pod podpisami, po wyborze celu reszta przygaszona. C: 360 gracze przed listą rund; $ bez „w kieszeni” (11 400 z 23 200), kieszeń osobno; nagłówek kolumny.
**lineupy** A: „Trenuj” także z wyskoku (ukryte tylko w biegu / 1 próba); główny zrzut Window z 3 sposobami; „Stań” kadr do ściany/rogu z techniką i kątem; 360 podpis przy swoim kółku; audyt: zapis grup przy analizie. B: „umie” = ≥ 3 zgodne rzuty TYM SAMYM sposobem (wyjdzie ok. 1); zestaw tylko z lineupów dodanych przez trenera; główna akcja „+ Dodaj lineup”. C: efekt przy każdym rzucie, puste bez „+”; kropki powtarzalności białe/fioletowe; w biegu/mieszane „tylko podgląd”.
