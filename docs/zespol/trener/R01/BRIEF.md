# Dział Trener, R01: budowa w kodzie

Właściciel (2026-12-23) kazał brać polecane warianty i budować. Makieta z R00 to cel wyglądu: odtwórz ją w aplikacji na prawdziwych danych, i zrób lepiej, gdzie się da. Styl aplikacji: A „studio taktyczne” (`docs/zespol/styl/R01/a/makieta.html`, `img/styl-a-*.png`), dużo zwijanych sekcji. Gdy na main jest `docs/zespol/styl/STYL.md`, ma pierwszeństwo.

## Praca
1. Jesteś w osobnym worktree. Start: `git fetch -q origin && git checkout -B zespol/trener/<rzecz>-v1 origin/claude/project-thread-hyp3kz`, potem `bash /tmp/wt.sh <baza>` (kopiuje node_modules i .env, własna baza z danymi testowymi). Postgres i Redis działają. Serwer: `npx next dev --turbopack -p <port>` w tle; na koniec zabij TYLKO swój proces (po PID). Nie rób `npm run build`, nie uruchamiaj `docker`, nie wołaj innych agentów. Komputer ma 4 rdzenie na wszystkich.
2. Logowanie: test@cs2analyst.local / test1234, 12 meczów, 3 dema pro, 3 znajomych. Dane są sztuczne (celownik 94° to nie błąd). Zmianę danych testowych rób tylko w swojej bazie.
3. Zrzuty: wzór `/tmp/shots/shot2.js` (skopiuj do swojego katalogu w /tmp, zmień port), 1280 i 360 px. Obejrzyj każdy narzędziem Read i popraw przed oddaniem. Zero poziomego scrolla w 360 px, zero błędów w konsoli.

## Pliki
- Ruszasz tylko pliki z zadania. Pliki wspólne: teksty dopisujesz WYŁĄCZNIE w przestrzeni nazw podanej w zadaniu (`pl.ts` i `en.ts`, te same klucze). Usuwasz klucze nieużywane po zmianie. Innych plików wspólnych (`prisma/schema.prisma`, `nav-items.ts`, `globals.css`, `components/ui`, `CLAUDE.md`, `e2e/**/__screenshots__`) nie ruszasz, chyba że zadanie mówi inaczej; potrzeby wpisz w RAPORT → wpisy.
- NIE ruszasz `src/lib/progress/metrics.ts`, `src/lib/findings/*`, `src/lib/analysis/*`, `CHALLENGE_POOL`, `src/lib/roles/roles.ts`: zmienia je równolegle dział Analiza. Część metryk i typów błędów wkrótce zniknie (noise, jump, reaction, overflick, smoke_wasted, same_spot, bad_force), więc kod ma działać, gdy metryki nie ma: bierz listy z danych, nie wpisuj kluczy na sztywno bez zabezpieczenia.
- Strict TypeScript, bez `any`, tokeny zamiast hex, `font-mono` dla liczb, komponenty z `src/components/ui`. Server Components domyślnie; interakcja bez przeładowania całej strony.
- Mało tekstu: ≤ 90 słów na wierzchu przy 1280 px w stanie początkowym. Szczegóły pod (i) lub „Więcej”. Porada ≤ 10 słów. Żadna istniejąca funkcja nie znika, może się schować.
- Nic nie udajemy: za mało prób = „za mało danych”, nie kolor. Brak danych pro = brak liczby pro.

## Koniec
Testy: `npx tsc --noEmit`, `npx eslint <twoje pliki>`, `npm run test:platform`, `npm run test:security` (gdy ruszasz API) oraz test podany w zadaniu; nową logikę przykryj sprawdzeniami w tym teście. Wyszukaj w `e2e/` testy dotykające ekranu i popraw je (bez zrzutów wzorcowych). Nie wyłączaj testów. Commit na swojej gałęzi (po polsku, stopka jak w `git log -1`), `git push origin <gałąź>`; nie na main.
Raport według `.claude/agents/specjalista.md`, krótko: gałąź, co zrobione, co niezrobione, testy z wynikiem, wpisy, ścieżki zrzutów.
