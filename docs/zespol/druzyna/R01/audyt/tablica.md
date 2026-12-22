# druzyna.tablica: audyt (bez zmian w kodzie)
**Dziś:** lista = formularz 4 pól + wiersze z miniaturą samej mapy. Edytor: 11 narzędzi, 6 kolorów, panel z 2 kartami pól, żetony „1–5”. Skróty: TB = `src/components/team/tactic-board.tsx`, board = `src/lib/team/board.ts`, draw = `src/lib/canvas/board-draw.ts`.

**Słabości**
1. Taktyka „z rundy” się nie rusza: krok 2 to kopia pozycji z kroku 1 + granaty (board:151-156). Trasy są w `RoundBreakdown.paths`, ale tylko jako nazwy miejsc. (sprawdzone uruchomieniem)
2. Ruch między krokami idzie prosto przez ściany i ignoruje narysowane strzałki (draw:239); granaty nowego kroku pojawiają się od razu na starcie ruchu (draw:235-237). Każdy krok trwa 1,3 s bez względu na taktykę (TB:79).
3. Żetony nie są naszymi graczami: nowa tablica daje cyfry (board:75-86), choć skład drużyny jest w bazie. Zmiana podpisu działa tylko w jednym kroku (TB:141-146).
4. Telefon: 10 żetonów w rogach co 0,055 szerokości (≈18 px przy 328 px), kółko ma ok. 22 px, więc leżą na sobie i pod „Krok 1/2” (board:78-79, TB:547).
5. Granat nie wie, kto i skąd rzuca (board:35), a krok nie ma zegara (board:47-52): na pytanie „kto i kiedy” tablica nie odpowiada.

**Błędy (z czytania kodu; 3 także uruchomieniem)**
1. Zmiany zrobione w trakcie zapisu dostają status „Zapisano” i zamknięcie karty nie ostrzega: `setDirty(false)` po odpowiedzi serwera (TB:191), edycja w tym czasie nie jest blokowana.
2. Konflikt (409) to ślepa uliczka: `save(force)` istnieje (TB:175), ale nic go nie woła; zostaje odświeżenie i utrata swoich zmian (można ręcznie uratować je przez „Duplikuj”).
3. Dużo odręcznych kresek = zapis odrzucony ogólnym „błąd”: limit 60 000 B (board:22, 67). Próba: 6 kroków po 4 długie kreski przechodzi, po 5 już nie. Brak ostrzeżenia w edytorze.
4. „Na tablicę” zawsze odwraca stronę (play-to-board.tsx:42), więc własny exec T zapisuje się jako taktyka CT. Nie zapisuje też rywala ani rundy źródłowej; „Duplikuj” gubi rywala (TB:207).
5. Ponów po usunięciu kroku może zostawić numer kroku poza listą: edycje przepadają po cichu (TB:158-165 bez korekty z linii 153; TB:143).
6. Cofnij działa litera po literze w nazwie/notatce kroku i zjada 60 pozycji historii (TB:287, 645, 651).

**Wyciąć / schować:** nazwa, mapa, duplikuj, PNG, usuń → pod „⋯”; kolory → pod Rysuj; 4 granaty → jeden Granat; „Pokaż poprzedni krok” → zastępują strzałki ruchu; akapit instrukcji → usunąć; gumka → kosz przy zaznaczonym (Delete już jest).
**Brakuje w danych:** krok: zegar; granat: kto, skąd (tor), chwila; ruch: trasa przypisana do gracza; żeton: SteamID; tablica: runda źródłowa (mecz, runda, tick). Wszystko mieści się w JSON `data` (`BOARD_VERSION` 2 + odczyt v1), bez migracji bazy. Trasy x,y z rundy trzeba dociągnąć z `RoundTicks`; bomby (kto niesie) nie mamy na tablicy. Nazwy miejsc z siatki `MapPlaceCell` tylko dla map z wgranym demem. Pasek „Powtarzacie” = powtarzane zagrywki; pominięcie już zapisanych wymaga zapisanego źródła zagrywki.
**Czas smoke 18 s** liczony z zegara kroków i stałej `SMOKE_LIFE_S` (`utility.ts:36`), nie z modelu; molotov 7 s z `FIRE_LIFE_S` (`utility.ts:59`).
**Zmiany:** duże: `tactic-board.tsx` (nowy układ, podział na mapę, oś, listę). Średnie: `board.ts` + `board-draw.ts` (v2, trasa, zegar), start z rundy z trasami. Małe: lista (miniatura z danych kroku), `play-to-board.tsx` (strona, źródło), 6 błędów wyżej.
