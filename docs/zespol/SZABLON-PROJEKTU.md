# Szablon pracy zespołem agentów (dla każdego nowego projektu)

> Spisane 2026-12-15 na podstawie pracy nad Vaelthorn. Plik nie zależy od konkretnej gry: kopiujesz go do nowego
> projektu, zmieniasz nazwy działów i od razu działa. Wzorcowe pliki do skopiowania wymienia §9.

## 1. Zasada w jednym zdaniu

Właściciel rozmawia tylko z **Prowadzącym**. Prowadzący otwiera **wątki działów**. Każdy dział ma swoich
**specjalistów** (subagentów), a każdy specjalista robi **jedną małą rzecz**. Każdą wersję najpierw sprawdza
**krytyk**, a dopiero potem właściciel ocenia ją na **stronie ocen**. Notatki właściciela trafiają do **pliku gustu**,
który czyta cały zespół.

## 2. Trzy poziomy

| Poziom | Kto | Co robi | Czego nie robi |
|---|---|---|---|
| 1. Prowadzący | czat projektu (koordynator) | słucha właściciela (tekst i głos), otwiera i zamyka wątki działów, zbiera ich wyniki w jedną krótką wiadomość, przekazuje decyzje | nie robi pracy działów sam |
| 2. Kierownik działu | jeden wątek na obszar (np. miasto, UI, walka, questy) | karta obszaru, plan rund, briefy dla specjalistów, bramka jakości, strona ocen, wnioski z ocen | nie wysyła właścicielowi niesprawdzonych rzeczy, nie rusza cudzych obszarów |
| 3. Specjalista | subagent z briefem roli | jedna rzecz, jej kolejne wersje, rendery lub makiety, raport w stałym formacie | nie zmienia plików wspólnych, nie pushuje na `main` |
| Krytyk | osobny subagent, tylko czyta | ocena wersji wg rubryki, 3 konkretne poprawki | nie zna tłumaczeń autora, nie edytuje |

Dyrektorzy (styl, świat/treść, technika, gameplay/UI) to subagenci kierownika działu: piszą biblię stylu, budżety
i briefy, oceniają po krytyku. Liczba wątków nie ma limitu. Lepiej 30 małych wątków niż 3 wielkie.

## 3. Faza 0: audyt przed budową

Zanim cokolwiek się zbuduje, każdy dział robi **rundę audytu bez zmian w kodzie**. Jeden audytor bada jeden system:
co jest, co jest słabe, co zrobić, z makietą. Wynik to karty na stronie ocen z wariantami A/B/C i rekomendacją.
Właściciel wybiera warianty (może głosem, zob. §6), a dopiero potem rusza budowa. Dzięki temu nie robimy pięciu
poprawek tej samej rzeczy.

Pierwszy audyt każdego projektu to **przewodnik stylu**: jedna scena próbna w 3 kierunkach. Zwycięzca staje się
biblią stylu dla wszystkich działów.

## 4. Runda

1. Kierownik działu wybiera rzeczy (nowe albo ocenione poniżej 80) i pisze brief każdej z nich: cel, odniesienia,
   budżet, pliki, które wolno ruszać, poprzednia ocena i notatka.
2. Specjaliści pracują równolegle (do 6 naraz), każdy w swoim klonie lub worktree i na swojej gałęzi.
3. Krytyk ocenia każdą wersję w skali 1–5: sylwetka/czytelność, styl, wykonanie, budżet, miejsce i funkcja. Na stronę
   trafia tylko wersja ze średnią ≥ 4 i bez oceny < 3. W przeciwnym razie autor robi jedną poprawkę, a jeśli nadal
   nie przechodzi, rzecz wypada z rundy.
4. Integracja: jeden agent techniczny scala gałęzie, wpisuje rzeczy do plików wspólnych i puszcza testy.
5. Strona ocen: jedna wiadomość do właściciela z linkiem i jednym zdaniem, co nowego.
6. Wnioski: oceny zamieniają się w decyzje, wzorce z notatek trafiają do pliku gustu, potem następna runda.

| Ocena | Co dalej |
|---|---|
| 80–100 „Podoba się” | zostaje: zamrożona, tylko integracja |
| 60–79 | poprawka wg notatki |
| 40–59 | mocna poprawka, dyrektor daje 2 kierunki |
| 20–39 | nowe podejście, warianty A/B |
| 0–19 | od nowa z nowym briefem |

Jeśli rzecz po 3 wersjach nie dobiła do 60, idzie do właściciela jako decyzja: zmienić, wyciąć albo zrobić inaczej.

## 5. Strona ocen

- Jeden stały artefakt na projekt i ten sam link dla wszystkich rund. Każda karta ma dział, tytuł, autora, etap
  (Koncepcja / Model / W grze / Kod), krótki opis, obraz, „gdzie to zobaczyć”, suwak „Nie podoba się … Podoba się”,
  notatkę i „Cofnij ocenę”.
- Oceny zapisują się w bazie strony, więc kierownik działu czyta je sam i nic nie trzeba wklejać.
- Generator: `tools/review/build.py`, a decyzje z ocen: `tools/review/oceny.py`.

## 6. Ocena głosem

Właściciel może przejść przez karty w rozmowie głosowej z Prowadzącym. Prowadzący wpisuje każdą decyzję do bazy strony
(źródło „głos”) i do pamięci projektu, a ogólne reguły do pliku gustu. Zdanie „zgadzam się na wszystko” znaczy, że
wszędzie obowiązują rekomendowane warianty. Wtedy każdy dział przechodzi do budowy, a nowe pytania zbiera Prowadzący
w głównym czacie.

## 7. Zasady jakości (obowiązują od pierwszego dnia)

- **Raz, a porządnie.** Lepiej mniej rzeczy, ale dopieszczonych. Nic nie trafia do właściciela bez krytyka.
- **Mniej funkcji.** Każdy filtr, opcja czy przełącznik musi mieć realną potrzebę użytkownika, mało kodu i zero
  wpływu na płynność. Jeśli to wątpliwe, nie dodajemy. Krytyk obniża ocenę za nadmiar.
- **Mało tekstu na wierzchu.** Jedna krótka linia, a szczegóły pod (i) albo „Więcej ▸”.
- **Plik gustu** (`GUST.md`): reguły z ocen z datą i źródłem. Nowsza reguła wygrywa ze starszą, a każdy brief zaczyna
  się od jego przeczytania.
- **Decyzje właściciela są ostateczne.** Nie proponujemy ponownie tego, co kazał zostawić.
- **Nikt nie otwiera prac, o które właściciel nie prosił.** Wątek bez zlecenia zatrzymujemy, a jego wyniki zostają
  nieużyte.

## 8. Porządek techniczny (żeby 20 wątków się nie zderzało)

- Każda rzecz ma w karcie obszaru listę swoich plików i tylko te może zmieniać. Pliki wspólne (teksty, rejestry,
  konfiguracja, dokumenty decyzji) zmienia tylko agent techniczny przy integracji. Specjalista zapisuje potrzebne
  wpisy w `WPISY.md`.
- Narzędzia na komputerze właściciela (edytor gry, Blender) mają plik blokady: `wątek | rzecz | start UTC`, ważny
  30 minut. Nie używamy myszy ani klawiatury, gdy właściciel pracuje. Paczki do wgrania leżą w jednym folderze,
  a właściciel wgrywa je naraz.
- **Bezpieczny push na `main`:** świeży płytki klon albo `fetch` z głębokością i `rebase --onto`. Nigdy zwykły
  `rebase` w płytkim klonie. Przed pushem sprawdzamy, że w kodzie nie ma znaczników konfliktu
  (`git grep -n '^<<<<<<< '`) i że testy przechodzą. Nigdy nie robimy force-pusha. Jeśli coś się zepsuje, naprawiamy
  to nowym commitem.
- Pamięć projektu: jeden plik na temat. Zapisujemy w niej to, o co następny wątek musiałby znowu pytać właściciela.

## 9. Start nowego projektu (kroki)

1. Wklej instrukcje z §10 do ustawień nowego projektu.
2. Skopiuj z repo Vaelthorn (`VDAPI/mmoBrainrotRoblox`): `docs/ZESPOL.md` (pełne zasady, do przerobienia na nowy
   projekt), `docs/zespol/_SZABLON-KARTY.md`, `.claude/agents/*.md` (briefy ról: zmień nazwy narzędzi i ścieżki)
   oraz `tools/review/` (strona ocen). Zacznij od pustego `docs/zespol/GUST.md` z regułami z §7.
3. Prowadzący publikuje stronę ocen (stały artefakt z bazą `oceny`) i zapisuje jej slug w `docs/zespol/STRONA.md`.
4. Runda 0, kalibracja: 4–8 rzeczy, które już istnieją, na stronę. Oceny właściciela dają pierwsze reguły gustu.
5. Faza 0: przewodnik stylu i audyty działów (§3). Potem budowa w rundach (§4).

## 10. Tekst do wklejenia jako instrukcje projektu

```
Pracujemy zespołem agentów. Rozmawiam tylko z Prowadzącym w czacie projektu (tekstem albo głosem).
Prowadzący otwiera osobny wątek na każdy dział lub obszar (ile trzeba, nawet kilkadziesiąt). Każdy wątek
działu jest kierownikiem: ma kartę obszaru, dyrektorów (styl, świat/treść, technika, gameplay/UI) i własnych
specjalistów-subagentów, a każdy specjalista robi JEDNĄ małą rzecz w kolejnych wersjach (v1, v2…).
Każdą wersję najpierw ocenia niezależny krytyk wg rubryki (czytelność, styl, wykonanie, budżet, miejsce i funkcja;
średnia ≥ 4/5). Dopiero wtedy trafia na jedną stałą stronę ocen (karta: obraz, krótki opis, gdzie zobaczyć, suwak
„Nie podoba się … Podoba się”, notatka). Ocena ≥ 80 = zostaje; niżej = poprawka, warianty A/B albo od nowa.
Moje notatki i decyzje głosowe trafiają do bazy strony, do pamięci projektu i do pliku gustu GUST.md, który
czyta każdy agent.
Zanim coś się zbuduje: audyt bez zmian w kodzie + przewodnik stylu (scena próbna w 3 kierunkach), ja wybieram.
Zasady: raz, a porządnie; mniej funkcji, a każda opcja musi zasłużyć na miejsce (potrzeba, mało kodu, zero lagów);
mało tekstu na wierzchu, szczegóły pod (i); nie otwierać prac, o które nie prosiłem; moje decyzje są ostateczne.
Technika: każda rzecz ma swoje pliki, pliki wspólne zmienia tylko agent techniczny, blokada na narzędzia
na moim PC, bezpieczny push na main (bez force-pusha, bez znaczników konfliktu, testy przechodzą).
Do mnie po każdej rundzie jedna krótka wiadomość z linkiem do strony ocen. Pisz po polsku.
Pełne zasady: docs/zespol/SZABLON-PROJEKTU.md i docs/ZESPOL.md w repo VDAPI/mmoBrainrotRoblox.
```
