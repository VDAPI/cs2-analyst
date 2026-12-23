# Dział Trener, R01: budowa w kodzie

Właściciel (2026-12-23) kazał brać polecane warianty i budować. Makieta z R00 to cel wyglądu: odtwórz ją w aplikacji na prawdziwych danych, i zrób lepiej, gdzie się da. Styl aplikacji: A „studio taktyczne” (`docs/zespol/styl/R01/a/makieta.html`, `img/styl-a-*.png`), dużo zwijanych sekcji. Gdy na main jest `docs/zespol/styl/STYL.md`, ma pierwszeństwo.

## Praca
1. Wszyscy pracują w jednym katalogu `/home/user/cs2-analyst`, równolegle, każdy w swoich plikach. Dlatego: żadnych poleceń git poza odczytem (bez `checkout`, `stash`, `add`, `commit`, `push`), bez `npm install`, bez `npm run build`, bez `docker`, bez kolejnych agentów. Commituje kierownik.
2. Serwer działa: http://localhost:3000 (dev, sam się odświeża). Nie zatrzymuj go i nie uruchamiaj drugiego. Baza lokalna jest wspólna: dane testowe wolno tylko dodawać, a przełączane ustawienia konta testowego przywróć.
3. Logowanie: test@cs2analyst.local / test1234, 12 meczów, 3 dema pro, 3 znajomych. Dane są sztuczne (celownik 94° to nie błąd).
4. Zrzuty: `cd /tmp/shots && node shot2.js <twój katalog> '[["nazwa","/adres"]]'` (1280 i 360 px; skrypt skopiuj pod swoją nazwę, gdy chcesz go zmienić). Obejrzyj każdy narzędziem Read i popraw przed oddaniem. Zero poziomego scrolla w 360 px, zero błędów w konsoli.
5. Gdy błąd typów lub kompilacji pochodzi z cudzego pliku, poczekaj chwilę i sprawdź ponownie; cudzych plików nie poprawiaj.

## Pliki
- Ruszasz tylko pliki z zadania. Pliki wspólne: teksty dopisujesz WYŁĄCZNIE w przestrzeni nazw podanej w zadaniu (`pl.ts` i `en.ts`, te same klucze; małymi zmianami narzędziem Edit, bo plik edytują też inni). Usuwasz klucze nieużywane po zmianie. Innych plików wspólnych (`prisma/schema.prisma`, `nav-items.ts`, `globals.css`, `components/ui`, `CLAUDE.md`, `e2e/**/__screenshots__`) nie ruszasz, chyba że zadanie mówi inaczej; potrzeby wpisz w RAPORT → wpisy.
- NIE ruszasz `src/lib/progress/metrics.ts`, `src/lib/findings/*`, `src/lib/analysis/*`, `CHALLENGE_POOL`, `src/lib/roles/roles.ts`: zmienia je równolegle dział Analiza. Część metryk i typów błędów wkrótce zniknie (noise, jump, reaction, overflick, smoke_wasted, same_spot, bad_force), więc kod ma działać, gdy metryki nie ma: bierz listy z danych, nie wpisuj kluczy na sztywno bez zabezpieczenia.
- Strict TypeScript, bez `any`, tokeny zamiast hex, `font-mono` dla liczb, komponenty z `src/components/ui`. Server Components domyślnie; interakcja bez przeładowania całej strony.
- Mało tekstu: ≤ 90 słów na wierzchu przy 1280 px w stanie początkowym. Szczegóły pod (i) lub „Więcej”. Porada ≤ 10 słów. Żadna istniejąca funkcja nie znika, może się schować.
- Nic nie udajemy: za mało prób = „za mało danych”, nie kolor. Brak danych pro = brak liczby pro.

## Koniec
Testy: `npx tsc --noEmit`, `npx eslint <twoje pliki>`, `npm run test:platform`, `npm run test:security` (gdy ruszasz API) oraz test podany w zadaniu; nową logikę przykryj sprawdzeniami w tym teście. Wyszukaj w `e2e/` testy dotykające ekranu i popraw je (bez zrzutów wzorcowych). Nie wyłączaj testów.
Raport krótko: lista zmienionych plików, co zrobione, co niezrobione, testy z wynikiem, wpisy do plików wspólnych, ścieżki zrzutów.

## Dopisek (styl A gotowy)
- Zasady: `docs/zespol/styl/STYL.md`, obowiązują. Klocki `src/components/studio/` oraz `InfoPopover`, `LinkTabs` z `@/components/ui` są już w kodzie: używaj ich, nie rób odpowiedników. Przykład gotowego ekranu: `docs/zespol/styl/R02/a/makieta.html`. Folderów `src/components/{studio,ui,layout}` nie zmieniasz.
- Piszemy do gracza małą literą („twoje”, „ty”), jak reszta aplikacji.
- Nowe wspólne rzeczy: `src/lib/progress/targets.ts` (cel długoterminowy, jedna reguła), plan tygodnia v2 (`src/lib/coach/plan.ts`: `start`/`current`/`target`, zamrożony na tydzień), `src/components/training/context.ts` (`TrainingContext`, `ctx.href`).
- Stare ekrany do wglądu: `/tmp/stare/{training,coach,progress,day-done}.tsx`. Każda ich funkcja ma mieć miejsce w nowym ekranie.

## Dopisek (poprawki po krytyku, runda 2)
- Baza liczb jest już poprawiona, korzystaj z niej: `start` = 5 meczów sprzed poniedziałku (null, gdy było ich < 3), `current` = 5 ostatnich, `content.played` = mecze od poniedziałku (0 → start i teraz są równe, nie pokazujemy postępu), `moments.start/perMatch/target` dla celów bez metryki (wszystkie błędy typu, 5 meczów), cele nigdy ostrzejsze niż pokazywana mediana pro (`proMedians(norms)` z `src/lib/progress/targets.ts`).
- Nazwy metryk: „Celownik od głowy”, „Refragi” (już zmienione w tekstach).
- Etykieta ma mówić prawdę także przy dziwnych danych. Czerwień = tylko błąd; „nie trafiony cel” jest neutralny.
- Do oddania zrzuty 1280 i 360 px każdego stanu wymienionego w zadaniu, w `docs/zespol/trener/R01/img/<rzecz>-<wersja>-<stan>-<szerokość>.png`; stare zrzuty tej samej rzeczy usuń. Dane do stanu możesz dodać w bazie lokalnej na osobnym koncie testowym.
