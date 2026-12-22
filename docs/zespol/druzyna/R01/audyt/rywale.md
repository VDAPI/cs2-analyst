# druzyna.rywale: audyt (R01). A = `src/lib/team/antistrat.ts`
**Dziś:** `/team/[id]/rivals/[rivalId]` i `/team-analysis/[folder]` (+ `/team-analysis/team`) to dwa widoki tej samej funkcji `analyzeRival()`: 2783 i 4199 px na 1280, zero map, choć `rounds[]` ma x,y i lądowania.
**Tylko rywal:** wnioski z radą, procent A/B, tempo, tabela wejść, retake, stacki, agresja CT, tabela graczy z rolami, notatka, „na tablicę”; dema CAŁEJ drużyny (≤15, wszystkie mapy).
**Tylko folder:** nazwane zagrywki (Split A · Con + Rampa) i powtórki, 1.–2. runda po pistolecie, AWP skąd i kiedy, lista rund z filtrami i „Odtwórz po kolei”, link publiczny, druk, własne nazwy pozycji; dema TYLKO moje, typu TEAM (≤40, jedna mapa).
**Powtórka:** default T, pozycje i ustawienia CT, utility, wejścia/taktyki, pistolety, wybór mapy, lista dem.
**Scalenie:** zostaje rywal (`TeamRival`), silnik bierze dema drużyny + przypięty folder i zawsze liczy jedną mapę. Kartka = 3 wnioski; reszta obu stron idzie do wspólnej „Analizy mapy”.
## Słabości i błędy (1–4 sprawdzone uruchomieniem `analyzeRival` na sztucznych rundach z Mirage)
1. **Wejście liczone za wcześnie:** strefa bomby to koło 1100 u od plantu (A:41, użycie A:696), więc obejmuje apps, wyjście z rampy, jungle i con. Dwóch T w apps + plant w 75. s = „wejście w 0 s, szybkie”. Con + jungle = „3 na A”, fałszywy stack. Psuje tempo, A/B, ustawienia i retake w obu analizach. Poprawka: callout bombsite (jak `paths`, A:731), koło tylko zapasowo.
2. **Pozycja gracza miesza mapy:** licznik miejsc jest per gracz, nie per mapa (A:811–812), „Bombsite A” z Mirage i Inferno daje 10/10; wniosek ma `map: null`.
3. **Kotwica to szum:** próg 60% tej samej nazwy (A:1351) spełnia zwykle cała piątka, więc 5 z 12 wniosków mówi to samo.
4. **Retake liczy rundy z 0 żywych CT** (warunek to sam plant, A:842), więc „słaby retake” bywa przegraną wcześniej rundą.
5. **Wybór wniosków:** waga = goły procent, bez próbki i skutku (A:1382); zmiana mapy ich nie filtruje (`[rivalId]/page.tsx:175`); ▶ mają tylko 2 z 16 typów; `tFast`/`tLate` piszą „rund T”, a dzielą przez rundy z wejściem (A:1198).
6. Rywal nie używa stref z „Pozycji na mapach” (`load.ts:379–384`), folder tak (`load.ts:529`): to samo miejsce ma dwie nazwy.
## Jak wybierać 3 wnioski
Kandydat: jedna mapa, ≥6 rund (pistolet ≥3) z ≥2 dem, ≥3 rundy do obejrzenia, konkretna rada. Wynik = dolna granica Wilsona (n/of) − typowa wartość na tej mapie + skutek (wygrane w tych rundach vs reszta tej strony).
Potem różnorodność: 1 × gdy atakują, 1 × gdy bronią, 1 × najlepszy z reszty (gracz/pistolet), max 1 o graczu. Pozycja gracza wchodzi tylko, gdy to AWP, samotny obrońca bomby albo miejsce nietypowe. Mniej niż 3 dobre = pokazujemy mniej, nigdy nie dopychamy.
## Wyciąć / schować
SteamID, edycja i usuwanie → „⋯”; tabela graczy, wejść, default, zakupy → Analiza mapy; „kto to entry” bez liczby → usunąć (za zgodą właściciela).
## Brakuje w danych
Typowa wartość na mapie (start: stałe w kodzie, potem średnia z raportów w bazie); plan per mapa i strona oraz autor zapisu (`TeamRival.notes` to jeden tekst); data meczu („jutro 20:00”); pozycja ofiary AWP w raporcie (jest w `Kill`); trasy to nazwy miejsc, bez x,y (linie rysujemy po korytarzach, które trzeba przygotować per mapa).
## Zakres
**Duże** (scalenie). Kartka + wybór wniosków: średnie (`antistrat.ts`, `[rivalId]/page.tsx`, `rival-tools.tsx`, nowy mini-radar). Błędy 1, 2, 4, 6: małe, podnieść `ANTISTRAT_VERSION`, najlepiej przed przebudową.
