# Dział Trener i rozwój (`trener`): stan

2026-12-23: polecane warianty z audytu R00 zbudowane, po decyzji właściciela „zrób tak, jak uważasz”. Karty ze zrzutami: runda `trener-R01` na stronie ocen, czeka na oceny.
- Karta działu: `docs/zespol/trener/KARTA.md`. Rundy: `docs/zespol/trener/R00/` (audyt, makiety), `docs/zespol/trener/R01/` (gotowe ekrany).
- Oceny krytyka: Dziś 4,0, Porady 4,2, Postęp 4,2, Ty vs pro 4,4, Znajomi 4,2, profil 4,2. Po ocenie „Dziś” miało dwie konieczne poprawki, obie są w kodzie i w testach, bez kolejnej oceny.

## Co jest
- „Trening” (`/training`): Dziś, Porady, Postęp. `/coach` i `/progress` przekierowują.
- „Ty vs pro” (`/play-like-pro`): Porównanie, Normy, Role. `/pro` przekierowuje.
- Znajomi: ranking z odległością do miejsca wyżej i trzy wyzwania tygodnia.
- Profil publiczny: tylko własny gracz konta; rola, FACEIT, mapy i klipy za osobną zgodą (Ustawienia, „Co widzą inni”); obrazek na Discorda.
- Cel tygodnia stoi od poniedziałku. „Bliżej” i „gorzej” tylko ponad zwykłymi wahaniami gracza, przy małej próbie „za mało danych”.

## Do zrobienia
1. Raport: karta „Trener AI” i „Top 3” mówią o tym samym. Scalić z działem Raport.
2. Sprawdzić na prawdziwych meczach właściciela (dane testowe to jeden sztuczny mecz powielony) i na większej puli dem pro: przy ~30 występach „Ty vs pro” mówi „mała próba”.
3. Bardzo rzadki błąd React #418 (niezgodny HTML) widziany raz w E2E; w 720 próbach na wersji produkcyjnej nie do powtórzenia, nie wygląda na nasze ekrany.
4. Drobne, opcjonalne uwagi krytyka: słowo przy ikonie wahań w nagłówku „Postępu”, wynik zwiniętych sekcji „Norm” na telefonie.
5. Domyślne cele (`goal` w `src/lib/progress/metrics.ts`) to mniej więcej środek wyników pro z `docs/zespol/dzialy/analiza/R02/normy.txt`
   (30 próbek z 3 meczów pro). Zmierzyć ponownie, gdy przybędzie dem pro. Refragi 31% i suche peeki 35% to nadal szacunek, bo tabela ma dla nich
   tylko kilka próbek. Wyzwania znajomych biorą te same liczby.
