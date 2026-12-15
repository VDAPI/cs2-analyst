# CS2 Analyst: zespół agentów i praca w rundach

> Właściciel 2026-12-15: globalna przebudowa. Produkt na subskrypcję głównie dla drużyn (analiza gry, wspólne
> oglądanie dem 2D), też dla graczy. Za dużo zbędnego tekstu, słaby model ML, ciekawe funkcje słabo wykonane.
> Ten plik to jedyne źródło zasad pracy zespołu. Ogólny szablon: `docs/zespol/SZABLON-PROJEKTU.md`.
> Briefy ról: `.claude/agents/*.md`. Działy: `docs/zespol/PODZIAL.md`. Gust: `docs/zespol/GUST.md`.

## 1. Zasada

Właściciel rozmawia tylko z **Prowadzącym** (czat projektu). Prowadzący otwiera **wątek na każdy dział**
(`PODZIAL.md`). Wątek działu jest **kierownikiem** (`kierownik.md`): ma kartę działu, dyrektorów i specjalistów.
**Jeden specjalista = jedna funkcjonalność** (`<dzial>.<funkcja>`) w kolejnych wersjach v1, v2…
Każdą wersję najpierw ocenia **krytyk**, potem właściciel na **stronie ocen** (`STRONA.md`).

## 2. Skład

| Rola (plik w `.claude/agents/`) | Robi |
|---|---|
| `kierownik` | karta działu, audyt, plan rund, briefy, strona ocen, oceny → następna runda |
| `dyrektor-styl` | wygląd, czytelność, ilość tekstu, mobile; przewodnik stylu |
| `dyrektor-tresc` | sens analizy CS, metryki, rady, teksty PL/EN |
| `dyrektor-produkt` | czy funkcja zasłużyła na miejsce, przepływ ekranów, co wyciąć lub schować |
| `dyrektor-tech` | agent techniczny: budżety, integracja, pliki wspólne, testy, bezpieczny push na `main` |
| `specjalista` | jedna rzecz, w swoim worktree i na gałęzi `zespol/<dzial>/<rzecz>-vN`, RAPORT |
| `krytyk` | niezależna ocena wg §5, tylko czyta |

Kierownik uruchamia role narzędziem Agent (`subagent_type` = nazwa pliku), specjalistów z `isolation: "worktree"`,
max 6 naraz.

## 3. Dział, rzecz, wersja

- Folder działu `docs/zespol/<dzial>/`: `KARTA.md` (z `_SZABLON-KARTY.md`), rundy `R00/`, `R01/`… z `karty.json`,
  `img/`, `oceny.json`, `oceny.md`, `WPISY-<rzecz>.md`.
- Rzecz ma stałe id `<dzial>.<rzecz>`; wersja rośnie przy każdej próbie.

## 4. Runda

1. Kierownik wybiera rzeczy (nowe albo ocenione < 80) i pisze brief każdej (szablon w `kierownik.md`).
2. Specjaliści pracują równolegle, każdy w swoich plikach.
3. Krytyk (rubryka §5) → dyrektor. Na stronę tylko średnia ≥ 4 i nic < 3; inaczej jedna poprawka, potem odpada z rundy.
4. Integracja: `dyrektor-tech` scala, wpisuje WPISY do plików wspólnych, puszcza testy, pushuje na `main`.
5. Strona ocen: `python tools/review/build.py docs/zespol/<dzial>/RNN` → publikacja → jedna krótka wiadomość z linkiem.
6. Wnioski: `python tools/review/oceny.py docs/zespol/<dzial>/RNN`, wzorce z notatek → `GUST.md`.

| Ocena | Co dalej |
|---|---|
| 80–100 Podoba się | zostaje, zamrożona |
| 60–79 | poprawka wg notatki |
| 40–59 | mocna poprawka, dyrektor daje 2 kierunki |
| 20–39 | nowe podejście, warianty A/B |
| 0–19 | od nowa |

Rzecz, która po 3 wersjach nie ma 60, idzie do właściciela jako decyzja: zmienić, wyciąć albo zrobić inaczej.
Usunięcie istniejącej funkcji zawsze wymaga zgody właściciela.

## 5. Rubryka krytyka (1–5)

1. **Czytelność**: co to jest i co z tego wynika widać w 3 sekundy, na 1280 px i na 360 px.
2. **Styl**: przewodnik stylu, Violet Lime, `DESIGN.md`, `GUST.md`; mało tekstu na wierzchu, szczegóły pod (i).
3. **Wykonanie**: poprawne dane i liczby, brak błędów, stany puste/ładowania, PL/EN.
4. **Budżet**: wydajność (JS, czas API, zapytania, płynność replay), mało kodu.
5. **Miejsce i funkcja**: realna potrzeba drużyny/trenera/gracza; zbędna opcja albo tekst = ≤ 2.

## 6. Pliki

- Rzecz rusza tylko pliki z `KARTA.md`. Działy nie ruszają nawzajem swoich plików (`PODZIAL.md`).
- **Pliki wspólne** zmienia tylko `dyrektor-tech`: `prisma/schema.prisma`, `src/lib/i18n/messages/*`,
  `src/components/layout/nav-items.ts`, `src/styles/globals.css`, `src/components/ui/` (poza działem `ui`),
  `package.json`/lockfile, `next.config.ts`, `src/middleware.ts`, `CLAUDE.md`, `docs/SESSIONS.md`, `e2e/` baseline'y.
- Bezpieczny push na `main`: aktualny `origin/main`, bez znaczników konfliktu (`git grep -n '^<<<<<<< '`),
  testy zielone, nigdy force-push.

## 7. Komputer właściciela

Narzędzia na PC (Remote Control, przeglądarka) mają blokadę `/mnt/project-files/zespol/blokady/<narzędzie>.txt`
(`wątek | rzecz | start UTC`, ważna 30 min). Nie używamy myszy ani klawiatury, gdy właściciel pracuje.

## 8. Strona ocen

Jeden stały artefakt dla wszystkich działów i rund (`docs/zespol/STRONA.md`). Karta: dział, tytuł, autor, etap
(Koncepcja / Makieta / Kod / Na stronie), opis, obraz, „gdzie zobaczyć”, suwak „Nie podoba się … Podoba się”,
notatka, „Cofnij ocenę”. Oceny w bazie strony (kolekcja `oceny`). Ocena głosem: Prowadzący wpisuje decyzje do bazy
(źródło „głos”), do pamięci projektu i reguły do `GUST.md`.

## 9. Kolejność startu (stan: `docs/zespol/STAN.md`)

1. **Runda 0 – kalibracja** (`docs/zespol/kalibracja/PLAN.md`): 6 istniejących ekranów na stronę ocen.
2. **Przewodnik stylu** (`docs/zespol/styl/PLAN.md`): jeden ekran próbny w 3 kierunkach, właściciel wybiera.
3. Audyty działów bez zmian w kodzie: Drużyna, Replay 2D, Raport, ML; potem reszta (`PODZIAL.md`).
4. Budowa w rundach.
