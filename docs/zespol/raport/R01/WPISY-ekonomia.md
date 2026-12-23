# WPISY: raport.ekonomia v1

## Porządki po scaleniu (plik poza zleceniem)
- `src/components/charts/lazy-charts.tsx`: usunąć eksport `EconomyChart` (3 linie). Wykres ekonomii nie używa już Recharts,
  strona importuje go wprost. Eksport kompiluje się, ale nikt go nie woła.

## Parser: skąd wiadomo, czy kwoty są po zakupach
- Zapisu sprzed poprawki **nie da się rozpoznać na pewno**: w bazie nie ma wersji ani ticka odczytu.
- Da się rozpoznać w jedną stronę: ktoś przed pierwszą śmiercią rundy strzela z broni droższej niż cały jego zapisany sprzęt
  (`recordedBeforeBuyEnd` w `src/lib/match/economy.ts`). W prawdziwym meczu 2:8 to R8, Deagle przy 200 $; w trzech testowych brak.
  Wtedy ekran nie ocenia graczy z tanim sprzętem i mówi o tym pod (i).
- Prośba do Parsera: razem z poprawką zapisać znacznik (np. `Round.economyTick Int?`; null = stary zapis).
  Wtedy `early` = brak znacznika i heurystykę można usunąć.
- Różnice sięgają w obie strony: w R7 Kolega 4 ma w bazie 4,5k, a po zakupach 1,1k (oddał albo sprzedał broń).

## Jeden próg pełnego zakupu
- `FULL_BUY_CASH` w `src/lib/match/economy.ts`: CT 3550 $, T 3350 $ gotówki (karabin z kamizelką, hełm osobno). W wartości sprzętu z gry
  to 3750 i 3550, bo startowy pistolet liczy się za 200 $.
- Parser (`classifyBuyType`, dziś 4000 dla obu stron) i Analiza (`FULL_BUY_EQUIP` w `tactics.ts`) mają inne progi, więc ekran meczu
  i profil mogą pokazać „Force” tam, gdzie ekonomia pokazuje „Full”. Do ujednolicenia przez te działy.

## Analiza: bonus za porażkę
- `lossBonus` w `tactics.ts` nie wie, że przegrana pistoletówka płaci od razu 1900 $ (licznik startuje od 1). Sprawdzone na kasie
  z prawdziwego meczu: R1 1900, po wygranej R3 1400, R4 1900, R6 1400, R8 2400. Ekran używa `lossBonusAt`.
- `DROP_MONEY.CT` = 3100 $, a M4 kosztuje 2900 $ od 28.01.2025.
