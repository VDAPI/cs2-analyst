# mapy.radary · audyt v3

Jest: 10 map, 13 obrazów 1024×1024 z plików gry (`public/maps`), skala w `src/lib/utils/maps.ts`, tło w `src/lib/canvas/radar.ts`, zoom w `map-viewport.tsx`.
**Współrzędne są dobre, nie ruszać.** Mirage: 3249 próbek pozycji, 99,7% w mapie, 64/64 zabójstwa; każda sprawdzona zmiana skali lub przesunięcie o 10 px daje gorzej. Innych map nie da się tak sprawdzić: w bazie są tylko dema Mirage.

## Najsłabsze miejsca
1. **Dół Nuke/Vertigo/Train rysuje się na górze.** Poziomy zna tylko `/callouts` (`callouts/page.tsx:45`) i strefy (`team/zones.ts:53`). Replay, heatmapy, granaty, lineupy, klipy, tablica: jeden obraz. Ustalone z kodu, bez dema Nuke.
2. **Dane giną na trzech jasnych mapach.** Kontrast błąd / CT / T na tle (mediana WCAG, próg grafiki 3:1):
   | | Mirage | Nuke | Cache | Anubis |
   |---|---|---|---|---|
   | replay (szary 0,6) | 4,1 / 5,4 / 8,3 | **2,2 / 2,9** / 4,4 | **2,2 / 2,9** / 4,5 | **2,3** / 3,1 / 4,7 |
   | heatmapy, granaty (szary 0,5) | 4,5 / 5,9 / 9,1 | **2,7** / 3,6 / 5,4 | **2,8** / 3,6 / 5,5 | **2,8** / 3,7 / 5,7 |
   | lineupy (kolor 0,75) | 3,6 / 4,7 / 7,1 | **1,6 / 2,1** / 3,2 | **1,6 / 2,2** / 3,3 | **1,7 / 2,2** / 3,4 |
   | styl A | 4,8 / 6,3 / 9,6 | 4,7 / 6,1 / 9,3 | 4,6 / 6,0 / 9,2 | 4,7 / 6,2 / 9,5 |

   Mirage, Dust 2, Ancient i Inferno są dziś w porządku na replayu i heatmapach: tam A daje tylko spójność i obrys.
3. **Każdy ekran inaczej.** Szary z kryciem 0,35 / 0,5 / 0,6 / 0,85 / 0,9 (klipy, heatmapy i granaty, replay, tablica, callouty), lineupy w kolorze 0,75 (`lineups/page.tsx:258`).
4. **Puste pole.** Mapa wypełnia 16% kwadratu na Nuke, 30% na Mirage. Sam kadr do treści: Mirage 1,22×, Nuke 1,10×.
5. **Nieostro.** Płótno ma 1024 px (`TOOL_CANVAS_SIZE`), ekran 2× potrzebuje 1396 px przy 698 px CSS. Zoom 4× skaluje gotowe płótno przez CSS, więc rozmazuje też napisy. **Większy plik bez większego płótna nic nie da.**

## Błędy funkcjonalne (osobno od wyglądu)
- Poziomy, punkt 1. API zabójstw i heatmapy nie wysyła `z` (jest w bazie: `victimPosZ`); ticks, granaty i bomba wysyłają.
- `/callouts` Mirage na 360 px: płótno 410 px, prawa strona mapy ucięta. · `/lineups` bez lineupów (Nuke) nie pokazuje radaru.
- `clip-render.ts:171` liczy szarość w każdej klatce mimo cache w `radar.ts`: 3,3 zamiast 1,3 ms (headless, bez GPU).
- `ctx.filter` ma niepewne wsparcie w Safari; tam radar może dziś być w kolorze. Nie sprawdzone na urządzeniu.
- Nuke: jasny piksel na 3 krawędziach obrazu.

## Warianty
**A · Cicha mapa** (`radary-a` Mirage + pula, `radary-a2` Nuke dziś/nowy w tej samej skali). Gdzie to się stało i na którym poziomie? Jeden styl z obrysem, A/B i spawny, oba poziomy naraz, przy poziomie liczba graczy CT i T. Koszt **L**: każdy ekran z mapą i pliki wspólne.
**B · Kadr na miejsce.** Co się dzieje na A? Mapa z wektora, ostra przy zoomie; Cała 64 = A 31 + Mid 15 + B 9 + Inne 9. Koszt **L**: kontury, rysowanie przy zoomie w `map-viewport.tsx`, kadry dla każdej mapy. Gubi część schodów i okien.
**C · Jeden ton na plikach z gry.** Te same obrazy, jasność i odcień wyrównane raz przy wczytaniu, bez `ctx.filter`; duży poziom z akcją, drugi obok do zamiany. Kontrast na górnych poziomach min. 3,9 / 5,1 / 7,8, na dole Nuke 3,1 / 4,1 / 6,3. Koszt **M**: `radar.ts`, `maps.ts`, `clip-render.ts`, `lineups/page.tsx`, poziomy jak w A2. Bez obrysu i bez zysku ostrości.

## Rekomendacja: A, w trzech krokach (pliki wspólne przez WPISY)
1. **Styl** (M): jeden obraz i jedno krycie wszędzie, 1024 px. `build-map-images.ts`, `public/maps`, `radar.ts`, `clip-render.ts`, `lineups/page.tsx`. Pula z dołem Nuke 190 kB (dziś 209).
2. **Poziomy** (L): `z` w 3 trasach (`matches/[id]/kills`, `matches/[id]/heatmap`, `api/heatmap`); podział progiem `lower.below` z `maps.ts` w replayu, heatmapach, granatach, lineupach, klipach i pozycjach. Tablica taktyk osobno: jej elementy nie mają poziomu, trzeba zmienić zapis (`BOARD_VERSION`).
3. **Kadr i 2048 px** (L), dopiero po pomiarze płynności replayu na telefonie: `maps.ts`, `radar.ts`, `map-viewport.tsx`. Pula 430 kB, jedna mapa 35–87 kB. `radary-a2` pokazuje stan po kroku 3; po kroku 2 poziomy są jeszcze w pełnych kwadratach.

**Zrzuty E2E do odświeżenia** (`test:e2e:update-snapshots`, 1280 i 360): płótna są w nich zamaskowane (`screens.spec.ts`), więc krok 1 zmieni tylko radar poza płótnem: `lineupy`, tła klipów (raport, przykład, klipy) i miniatury map (listy meczów, biblioteka, drużyna, wybór meczu w narzędziach). Krok 2 nic w nich nie zmieni (dane testowe to tylko Mirage, jeden poziom), więc poziomy wymagają osobnego testu. Krok 3 zmieni układ replayu, heatmap i granatów. Sam wygląd radaru trzeba obejrzeć ręcznie; `/callouts` nie ma zrzutu wcale.
**Uwaga:** tablice zapisują pozycje jako ułamek pełnego obrazu (`team/board.ts:4`), więc kadr ma być widokiem, nie przyciętym plikiem. Przełącznik Góra/Dół na `/callouts` zostaje (rysowanie stref jest na poziom).

## Co na makietach jest przykładem lub robione ręcznie
Gracze na Nuke (brak dema). „Kontrast” = kropka CT do mediany tła z tabeli wyżej (dziś = replay); dół Nuke 5,9. Miniatury rozjaśnione ×1,5 (Vertigo i Train ×1,35), bo obrys ginie przy ok. 100 px; w kodzie zrobi to osobny plik miniatury. Ramki A/B i spawny odczytane z obrazów, do dopisania dla reszty map. Kadry w B. Próg jasności dołu Vertigo dobrany ręcznie (automat gubił połowę mapy). Pierwszych zabójstw jest 9, bo runda 10 nie ma ich w danych. Obrazy: `makiety/radary-gen.py`, kontury B: `radary-gen-wektor.py`.
