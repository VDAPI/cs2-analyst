# mapy.callouty: audyt R01 v3 (/callouts, faza 0)

**Co jest:** radar z polami nazw z gry (Mirage: 911 pól, 26 nazw), strefy-wielokąty admina, wersja drużyny
(`TeamMapZone`), formularz: nazwa, pozycja CT, wejście T na A/B. Korzysta z tego analiza drużyny, anti-strat i lineupy.
Zmierzone Playwrightem na żywej aplikacji (zapisy zablokowane), zrzuty `img/teraz/callouty*`.

## Najsłabsze miejsca
1. **Napisy nieczytelne**: 13 px na płótnie 1024 = realnie 7,6 px (1280) i 5,2 px (360); 26 etykiet, 5 par nachodzi,
   bo rysujemy „skrót (nazwa z gry)” (`callout-map.tsx`, pętla `for (const p of places)`).
2. **360 px**: mapa ma 410 px szerokości i zaczyna się na x=16, więc 65 px (16%) jest ucięte. Rozpycha ją tabela 408 px
   (siatka bez `minmax(0,1fr)` poniżej `lg`). Ta sama tabela na 1280 ma 408 px w ramce 358 px, bez przewijania.
3. **Telefon zablokowany**: `touch-none` – przesunięcie palcem nad mapą przewija 0 px, nad nagłówkiem 235 px. Dwa palce w trybie
   rysowania zamiast powiększyć dodają 2 rogi. Zoomu brak (nie używa `MapViewport`).
4. **Poprawa kształtu = usuń i narysuj od nowa**: formularz nie zmienia punktów, choć API PATCH przyjmuje `points`.
5. **Tekst**: 238 słów, w tym 3-wierszowy opis, drugi akapit obok i tabela 26 × 4, która powtarza mapę.
6. **26 przypadkowych kolorów** nic nie znaczy; mapa nie pokazuje tego, o co chodzi, czyli podziału na 5 pozycji CT.

## Błędy funkcjonalne
- Mała strefa w dużej: analiza bierze najmniejszą (`withZones`), klik pierwszą narysowaną (`hitAt`). Mapa podświetla i edytuje inną niż ta, której używa analiza. Sprawdzone skryptem.
- `placeKey` wycina wszystko poza a–z0–9: „Окно” i „Кухня” mają ten sam pusty klucz, więc dzielą pozycję CT i wejścia. „Łącznik” → `cznik`.
- Ponad 64 rogi albo limit stref: tylko „Nie udało się zapisać”, bez powodu.
- Członek drużyny domyślnie widzi „Wspólne”, a jego analizy liczą z pozycji drużyny (`positionsTeamId`).
- **Kopia stref**: w `prisma/map-zones.json` i w bazie testowej jest 0 stref, więc narysowane przez właściciela są zapewne tylko na jego PC. Przed budową `npm run zones:export`.
- Dane: 1 mecz, 9 rund, 41 ustawień CT 20 s po starcie: B 8, Short 3, Window 2, Con 2, A 7, **CT Spawn 14** (dziś liczone jako A, razem 21),
  **bez pozycji 5** (Palace 4, Rampa A 1). Analiza może zawyżać A, o ile strefy właściciela tego już nie poprawiają (nie widać ich tutaj).

## Wyciąć / schować
Opis i akapit admina → (i). Obie tabele → mapa z przełącznikiem CT/T (lista zostaje pod „Lista ▸”, potrzebna klawiaturze i czytnikom). Mapy (7 przycisków) → jedno menu. Wszystkie funkcje zostają.

## Warianty (prawdziwe demo Mirage; pola przycięte do ścian nowego radaru z radary A)
- **A „Obrysuj”** – *jak poprawić granicę?* Ciągniesz róg, kropka na krawędzi dodaje nowy, „+ Strefa” rysuje od zera. Magnes do ścian, na telefonie
  zbliżenie (rogi ≥ 36 px) i lupa. 5 pozycji CT: gruby obrys, duża nazwa. Góra/Dół na mapie; ukryta strefa = przerywany ślad na mapie i „Przywróć” pod edytorem, na 360 px pod „⋯” razem z Widokiem i „Usuń”.
- **B „Przypisz dotknięciem”** – *czyje to miejsce?* Wybierasz pozycję, dotykasz obszarów. Najszybsze, ale granice idą za nazwami gry.
  Koszt **L**: drużyna nie ma poprawek nazw (`MapCallout` jest tylko wspólny), więc nowy model albo zamiana pól na wielokąty.
- **C „Mapa z danych i luki”** – *gdzie naprawdę stoimy i co jest źle nazwane?* Stan główny: mapa i liczby z 1 meczu, bez werdyktu
  (pełna kropka = ma pozycję, pusta = nie ma). Od 3 meczów trener widzi „Do poprawy” (`#popraw`): przerywany obrys, numer, gotowy krok.
**Koszt A + C = L.** Drużyna nie może dziś ruszyć pola z gry (`!teamId`, `callout-map.tsx:287`), a pole to siatka 128 u: pierwsza edycja musi
zamienić je w strefę (obrys, ≤ 64 rogi). Pliki: `callout-map.tsx`, `callouts/page.tsx`, nowy `src/lib/canvas/zones.ts`, `src/lib/team/` (liczby z C,
dział Drużyna); przez WPISY: `map-viewport.tsx` (gest dla edytora), `messages/*`.
**Liczby z wielu meczów: z zapisu.** `NormSample.profile.spots` ma już punkty 20 s każdego gracza (`roles.ts:333`); sprawdzone na tym meczu: 41 punktów, rozkład
jak na makiecie. Nazwę nadaje `withZones` przy odczycie: bez dekodowania. `antistrat.ts:801` liczy to samo z `RoundTicks`, a cache (`load.ts:514`) kasuje każda edycja strefy.
**Sąsiad po przesunięciu granicy** bez zmian. Luka → wraca nazwa z gry. Nakładka na pole z gry → wygrywa strefa, na inną strefę → mniejsza (`withZones`); edytor musi to od razu pokazać.
**Kolejność:** 0) `zones:export` u właściciela + naprawa `hitAt` (S) → 1) mapa z C, widok gracza (M) → 2) edytor A (L) → 3) lista luk (M). B odłożyć. **Rekomendacja: A na mapie z C**: naprawia granice i telefon, działa też na mapach bez dem.
**Przykłady, nie dane:** „Drużyna”, ukryta „Stairs” (dziś ukryć można tylko strefę, nie pole z gry), próg 3 meczów, cięcie CT Spawn 9/5 (ręczna linia). Con = obrys pola z dema, nie strefa właściciela.
**Atrapy:** Zapisz, Gotowe, Usuń, + Strefa, Przywróć, Podziel, Przypisz, widok T, linia cięcia. Stany: A `#lupa` `#wiecej` `#nuke`, C `#popraw`.
