# Dział 6: Silnik analizy (`analiza`) — stan 2026-12-22

**Audyt R01 zrobiony, 8 kart na stronie ocen (runda `analiza-R01`), czekamy na decyzje właściciela.**
Kodu aplikacji nie zmieniano. Krytyk: 7 kart ≥ 4,0; `aim` dostała 3,8 z listą 4 poprawek „po nich 4,0 i na stronę”,
poprawki wprowadzone, bez kolejnej oceny. Karta ról odpadła (3,2) i wraca w R02.

## Wynik
6 prawdziwych dem, 5629 zgłoszeń, 724 ocenione pojedynczo: 123 prawdziwe, 166 wątpliwych, 435 fałszywych (60%).
Druga ocena w ciemno na 58: 38 zgodnych, 2 odwrotne, 18 różni się o „wątpliwy” (kappa 0,48). Oceniali agenci, nie trener.

| Karta | Polecam | Na gracza na mecz |
|---|---|---|
| wiarygodnosc | A: ukryć 6 typów bez ani jednego prawdziwego | razem ok. 95 → 11–12 |
| dzwiek | D: ukryć bieg i skok, reguła C do sprawdzenia | 39 → 0 |
| strzelanie | B nowe mecze (niecelność z dema), C stare | 17 → 4,4 |
| aim | C: bez reakcji i overflicku | 6,5 → 1,3 |
| utility | C: flash w swoich, śmierć z granatami, granat raniący swoich | 18 → 3,2 |
| taktyka | B: droga po mapie + czy kolega mógł pomóc | 11 → 2,4 |
| normy | C: mediana pro bez oceny do 8 + 8 meczów | — |
| ekonomia | C: ukryć zły force i śmierć z kasą | — |

Reguły dobrano na tej samej próbie: przed wdrożeniem sprawdzić na nowych demach.

## Błędy danych (naprawić przed progami)
1. Prędkość w `RoundTicks` 4× za duża (`src/lib/parsers/replay-data.ts:123`) — karta Parsera. Nie stroić progów wcześniej.
2. Trafienia M4A1-S / USP-S nie łączą się ze strzałami (gra zapisuje `m4a1`, `hkp2000`): 1,3% zamiast 18,1% i 4,7% zamiast 20,6%
   (`movement.ts:236-250`, `aim.ts:477-493`) — nasze.
3. Runda cofnięta liczona dwa razy i trener jako gracz — karta Parsera. Zakup czytany na końcu freeze time — zgłoszone Parserowi.
4. `spottedBy` odświeża się co ok. 0,5 s, więc reakcja i „czas do obrażeń” są niemierzalne, a błąd celownika zaniżony.
5. Jedna śmierć daje dwa sprzeczne błędy taktyczne; spray liczy kule po śmierci wroga; schody udają skok.

## Kolejność po decyzjach
1. Poczekać na poprawkę prędkości i rund u Parsera, naprawić łączenie trafień (pkt 2).
2. Wdrożyć wybrane warianty, po jednym typie, z bumpem `*_VERSION`. Najwyżej jeden błąd na serię / rundę robi detektor, nie raport.
3. Ukryte typy i metryki uzgodnić: `findings/` (Raport), Postępy i wyzwania (Trener), `/mechanics`.
4. Nowe dema: ponowna próba na zgłoszeniach, których nie widziały reguły.
5. R02: role (dziś 4 z 8 znanych ról pro; nowe reguły 8 z 8, ale na tych samych graczach; anchor psuje się na Nuke).

## Jak odtworzyć dane
Dema: publiczne `github.com/pnxenopoulos/awpy-fixtures` (`manifest.json`, pliki w release). Prawa do użycia w produkcie niesprawdzone, tylko testy.
Postgres i redis lokalnie, `npm run db:push`, potem `npm run bench:parse -- <plik.dem> --keep`.
Moment na mapie: `npx tsx --tsconfig tsconfig.json docs/zespol/dzialy/analiza/narzedzia/moment.ts <findingId> <plik.png>`.
Karty: `R01/karty.py` → `karty.json`; obrazy `R01/panele/`; audyty specjalistów i werdykty `R01/specjalisci/`; skrypty jednorazowe `R01/skrypty/`
(część czyta pliki robocze z `/tmp`, których już nie ma).
Strona ocen: przed publikacją porównać `dane.json` na żywo ze wspólnym folderem, inne działy publikują równolegle.
