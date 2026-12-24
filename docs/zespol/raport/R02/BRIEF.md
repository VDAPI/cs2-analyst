# Raport R02: runda szlifu, próg krytyka 4,5

Właściciel (2026-12-23): próg krytyka idzie z 4,0 na **4,5**. „Dobre, można pokazać” już nie wystarcza, ma być **wow i przydatna wiedza**.
Runda R01 była oceniana na krótkim meczu (10 rund). Na pełnych meczach (23–30 rund) ekrany się rozjeżdżają: to jest teraz punkt odniesienia.
Właściciel ocenia ze zrzutów, więc pierwszy widok na 1280×800 ma sam się bronić.

## Co to znaczy 4,5
1. **Jeden mocny obraz na pierwszym ekranie**, nie siatka równych kafli. Po 5 sekundach wiadomo, co się stało i co kliknąć.
2. **Wniosek, nie zrzut danych.** Długa lista ma na górze to, co z niej wynika; reszta pod „Pokaż wszystkie”.
3. **Zero dziur i ścisku**: żadnej pustej kolumny, żadnych nachodzących napisów, żadnego wyrazu łamanego na 3 linie. Równe linie bazowe w wierszach.
4. **Wszystko się łączy**: wskazanie wiersza podświetla mapę i rundę, i odwrotnie; z każdego momentu jeden klik do klipu lub replaya.
5. **Prawda.** Nie pokazujemy porównań, których nie potrafimy obronić (niżej: pro).
6. Dobrze przy 0, 1, 3 i 20 sytuacjach, przy 13 i 30 rundach, przy długich nickach, w obu językach.

## Pro: przestajemy pokazywać szacunki
Szacunki z `src/lib/norms/reference.ts` nie zgadzają się z pomiarem naszego kodu na meczach pro (np. crosshair 2,4°, w pliku 7°; pomiary: `docs/zespol/dzialy/analiza/R02/normy.txt`).
Dlatego wartości z `source: "reference"` **nie pokazujemy** w raporcie, mechanice i profilu. Zamiast tego porównanie z tym, co na pewno wiemy:
**z pozostałymi graczami tego samego meczu** (miejsce 1–10, kropki 10 graczy). Zmierzone normy (`source: "pro"`) pokazujemy jak dotąd.
Robi to rzecz `liczby`; inni nie dodają nowych „pro ≈”.

## Czytaj
`CLAUDE.md`, `docs/zespol/GUST.md`, `docs/zespol/styl/STYL.md` (układ stylu A, obowiązuje), `docs/zespol/raport/KARTA.md`, `docs/zespol/raport/R01/krytyk.md`.
Używaj klocków z `src/components/studio/` i `src/components/ui/` (nie zmieniaj ich). Nie pisz drugi raz tego, co jest w `src/lib/findings/`, `src/lib/match/`, `src/lib/studio/`.

## Zasady
- Ruszasz tylko pliki ze swojego zlecenia i swój plik tekstów (`src/lib/i18n/messages/raport/{pl,en}/…`, te same klucze w obu). Reszta: `docs/zespol/raport/R02/WPISY-<rzecz>.md`.
- Żadna istniejąca funkcja nie znika po cichu; przeniesione wypisz w RAPORCIE jako „było → gdzie jest”.
- Mało tekstu: tytuł do 5 słów, rada do 12 słów, reszta pod (i). Naturalna polszczyzna bez myślników „—”. Żargon CS zostaje. Zero słów wewnętrznych („norma”, „próbka”).
- Czerwień tylko błędy, limonka tylko wygrana / najlepsze / jeden główny przycisk, przegrana neutralna, fiolet = replay i wybór, niebieski CT, żółty T.
- Tokeny, nie hex. Tekst min. 12 px. Cel dotyku 44 px na telefonie. `focus-visible`. `prefers-reduced-motion`. Bez `any`. Usuń stary kod, który zastępujesz.
- 1280×800 i 360×780, zero poziomego scrolla strony, zero błędów w konsoli. Sprawdź też 1440×900 i 768 px.

## Środowisko
- Twój worktree: `/home/user/wt/<rzecz>`, gałąź `zespol/raport/<rzecz>-v2`, `node_modules` i `.env` gotowe (w `node_modules` twarde linki: nic tam nie zmieniaj ani nie instaluj). Pracuj tylko tam.
- Baza `cs2a_r02` jest wspólna: **nie zmieniaj w niej danych** i nie uruchamiaj `db:push`. Nicki są już zmyślone, zrzuty można pokazywać.
- Mecze: Mirage 16:14 z dogrywką `cmy0qy1rg059m7dx7kmuaf599` (gracze: Ferdek `76561199810724413` 6 kosztownych; bobr `76561199852567457` 4; NoScope_K `76561199203948380` 1);
  Inferno 13:10 `cmy0qyd7e0aqo7dx70kg6hown` i Nuke 11:13 `cmy0qyprl0fmn7dx7v03yf8kq` (r0ka `76561198319723208`, Jastrzab `76561198216891576` grają w obu);
  Dust 2 13:6 `cmy0qxsdi021x7dx75k7ucy6v`; Mirage 13:0 `cmy0qyxyu0kd17dx7eua8lz5m`; krótki 2:8 `cmy0bh25000037d9jlx5p5x62`; przykładowe z kontem testowym `cmy0bgxvf02h17d7nchs9g6el`.
- Serwer: `cd /home/user/wt/<rzecz> && NODE_OPTIONS=--max-old-space-size=1800 NEXTAUTH_URL=http://localhost:<port> npx next dev -p <port>` w tle, port ze zlecenia. Na końcu zatrzymaj swój proces po PID.
  Komputer ma 4 rdzenie na 6 osób: bez `next build`, bez E2E, bez zbędnych przeładowań.
- Zrzuty: `B=http://localhost:<port> NODE_PATH=/opt/node22/lib/node_modules node /tmp/zrzut.js <plik-bez-rozszerzenia> "<adres>" ["click=<nazwa przycisku>"] ["wait=ms"] ["eval=js"] [-- <następny>]`
  daje `-1280.png`, `-1280-full.png`, `-360.png`, `-360-full.png` i wypisuje błędy konsoli. Sesja jest gotowa w `/tmp/gracz.jar` (nie loguj się od nowa).
- Punkt wyjścia (zrzuty obecnego stanu): `/tmp/r02/<ekran>-1280-full.png` itd.

## Koniec
`npx tsc --noEmit`, `npx eslint <swoje pliki>`, `npm run -s test:findings`, `npm run -s test:platform` (plus testy swojej rzeczy). Nowa czysta logika = nowy test w odpowiednim `scripts/test-*.ts`.
Popraw specyfikacje `e2e/`, których teksty lub przyciski zmieniasz (bez wzorców zrzutów). Obejrzyj swoje zrzuty jako krytyk z progiem 4,5 i popraw najsłabsze miejsce, najmniej dwie rundy.
Zrzuty końcowe do `docs/zespol/raport/R02/img/<rzecz>-v2-1280.png` i `-360.png` (pierwszy widok) oraz `-1280-full.png`, `-360-full.png`. Commit na swojej gałęzi, bez pusha, z końcówką jak w ostatnim commicie.
Ostatnia wiadomość: RAPORT z `.claude/agents/specjalista.md` + „było → gdzie jest”.
