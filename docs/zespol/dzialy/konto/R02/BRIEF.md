# Konto R02: budowa wybranych makiet (wspólny brief)

Właściciel 2026-12-23: „zrób tak, jak uważasz (…) najbardziej rekomendowana opcja, wybierz ją (…) żeby wszystko było perfekcyjnie”. Budujemy polecane makiety.

## Zasady
- Makieta (HTML i obraz) jest wzorem: układ, liczba słów, stany. Dane prawdziwe z bazy, żadnych przykładowych liczb. Czego nie ma w danych, tego nie zmyślamy.
- Czytaj `CLAUDE.md`, `DESIGN.md`, `docs/zespol/GUST.md`, `docs/zespol/dzialy/konto/KARTA.md` i w `R00/krytyk.md` listę „Zanim powstanie kod”.
- Żadna dzisiejsza funkcja nie znika. Jeśli makieta jej nie pokazuje, trafia pod „Więcej”, (i) albo menu.
- Mało tekstu, szczegóły pod (i), które działa też na dotyk i z klawiatury. 1280 i 360 px bez poziomego przewijania, cele dotyku min. 44 px na telefonie.
- PL i EN przez `t()`. Teksty tylko w swoim pliku `src/lib/i18n/messages/{pl,en}/<ns>.ts`. Usuń klucze, których nikt już nie używa (sprawdź grepem).
- Kolory tylko tokenami. Komponenty z `src/components/ui/`. Bez nowych bibliotek.
- Tylko pliki ze swojego briefu. Inne działy pracują równolegle. Potrzebna zmiana w pliku wspólnym (schema.prisma, globals.css, nav-items.ts, components/ui, middleware, CLAUDE.md): opisz ją w raporcie, nie rób.
- Kod prosty i krótki. Komentarze po angielsku, tylko gdy tłumaczą powód.

## Środowisko
- Pracujesz w swoim katalogu `/home/user/wt/<nazwa>` (gałąź już założona). `.env` ma własną bazę, Redis i port. Konto testowe: test@cs2analyst.local / test1234 (admin, 3 mecze).
- 4 rdzenie na wszystkich: `npx next dev --turbopack -p <port>`, nie `npm run build`. Worker (`npm run worker:parse` lub to, co w package.json) tylko gdy potrzebny. Wyłącz po sobie tylko swoje procesy, po PID.
- Zrzuty: Playwright globalny (`NODE_PATH=$(npm root -g)`), `chromium.launch()` bez opcji, 1280 i 360 px, `deviceScaleFactor: 2`, do `docs/zespol/dzialy/konto/R02/img/<rzecz>-*.png`. Obejrzyj je i popraw, co odstaje od makiety.

## Gotowe, gdy
1. `npx tsc --noEmit`, `npx eslint <twoje pliki>` i testy `npm run test:*` dotyczące zmiany przechodzą. Nowa trasa API: `npm run test:security`. Nowa logika: test w istniejącym skrypcie.
2. Testy w `e2e/` dotyczące Twoich ekranów są dostosowane do nowego układu (bez usuwania sprawdzeń). Zrzutów wzorcowych nie ruszaj.
3. Przeklikane w przeglądarce, z danymi i bez danych.
4. Commit na swojej gałęzi, bez push. Raport w układzie z `.claude/agents/specjalista.md`, z listą odstępstw od makiety i powodem.
