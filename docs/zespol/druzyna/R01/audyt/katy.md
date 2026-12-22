# druzyna.katy: audyt
**Dziś:** tabela „Pozycje: zabójstwa i śmierci” na dole profilu gracza (`players/[steamId]/page.tsx:1025`): pozycja, strona, K, D. Bez mapy, bez wroga, bez rund, bez widoku drużyny.

**Błędy (potwierdzone w kodzie)**
1. Zła strona po dogrywce. `src/lib/team/spot-stats.ts:35-40` zakłada, że strona końcowa = strona z 2. połowy. Porównałem z `ruleSideAtRound` (`sideSplit.ts`):
   mecz na 28, 30, 33 lub 40 rund = wszystkie 24 rundy podstawowe mają odwrócone CT/T, a dogrywka ląduje w „?”. Mecze 34- i 36-rundowe tracą tylko dogrywkę, mecze do 24 rund są poprawne. Naprawa: `createSideResolver(rounds)`.
2. Zabójstwo kolegi liczy się jak wygrany pojedynek, śmierć od kolegi jak przegrany: `spot-stats.ts:80` odrzuca tylko samobójstwa. Trzeba porównać `MatchPlayer.team` obu graczy.
3. Granaty (`hegrenade`, `inferno`, `molotov`) liczą się jak wygrana z pozycji: zapytanie w `spot-stats.ts:57` nie pobiera nawet `weapon`.

**Słabości**
4. Progi za niskie: `spot-stats.ts:22-24` (4 zdarzenia, stosunek 1,8 / 0,6). Gracz z równą szansą 50/50 dostaje kolor w 62% przypadków przy 4 pojedynkach i w 34% przy 10.
   Propozycja: od 10 pojedynków i dolna granica Wilsona (z = 1,645) powyżej 50% → 6–15% przy 10–40 próbach. Reszta szara. Przy wielu pozycjach pojedyncze fałszywe kolory nadal się zdarzą.
5. Zły zakres dla drużyny: `spot-stats.ts:45-47` czyta tylko dema oglądającego, `kind: "PLAYER"`, 60 ostatnich na wszystkie mapy razem. Mecze drużyny ma już `findTeamMatches` (`team/load.ts:194`, z usuwaniem duplikatów).
6. Pozycja „?” jest wycinana bez śladu, a lista cięta do 14 wierszy (`spots-table.tsx:13`): sumy nie zgadzają się z K/D gracza.

**Wyciąć / schować:** akapit nad tabelą (`page.tsx:1029`) pod (i); na profilu gracza tabelę zastąpić tą samą mapą, bez drugiej wersji.
**Dane są:** pozycje obu graczy, broń, `isFirstKill`, tick → linie, „od AWP”, „pierwsza śmierć”, ▶ replay; „bez tradu” = zabójstwo zabójcy w oknie 3 s (jak w `tactics.ts`).
**Brakuje:** pojedynków bez zabójstwa (wygrany kąt, po którym wróg uciekł) i czasu trzymania pozycji, więc „pojedynek” = tylko zabójstwo albo śmierć.
Pozycja ofiary bywa miejscem ucieczki, nie kąta. Nazwy z gry są grube („A”); Ticket, Triple czy Ninja wymagają stref z `/callouts`. Mapy bez dema mają brak nazw.
**Rozmiar:** średnie. `spot-stats.ts` przepisany na czysty moduł + ładowanie (średnie), nowy komponent mapy na `MapViewport` (średnie), `spots-table.tsx` do zastąpienia (małe), test bez bazy (małe). Bez zmian w schemacie.
