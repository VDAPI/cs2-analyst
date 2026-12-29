# Gust właściciela (reguły z ocen i decyzji)

Czyta każdy agent przed pracą (`docs/ZESPOL.md` §9). Nowsza reguła wygrywa ze starszą. Format: reguła (data, skąd).

## Ogólne
- Raz, a porządnie: lepiej mniej rzeczy, ale dopieszczonych. Nic nie trafia do właściciela bez krytyka (2026-12-15, szablon §7).
- Decyzje właściciela są ostateczne; nie proponujemy ponownie tego, co kazał zostawić (2026-12-15, szablon §7).
- Nikt nie otwiera prac, o które właściciel nie prosił (2026-12-15, szablon §7).

## Produkt
- Jakość ponad zużycie kredytów: rób jak najlepiej, nie oszczędzaj na agentach i wersjach (2026-12-15, właściciel).
- 11 działów wystarczy; każdy kierownik sam tworzy specjalistów, każdy od jednej rzeczy, robionej perfekcyjnie (2026-12-15, właściciel).
- Cel: narzędzie na subskrypcję **głównie dla drużyn** (analiza gry, wspólne oglądanie dem 2D), też dla
  pojedynczych graczy; ma mieć wszystko, czego drużyna naprawdę potrzebuje (2026-12-15, właściciel).
- Ciekawe funkcje są, ale słabo wykonane: najpierw dopieścić istniejące, potem nowe (2026-12-15, właściciel).
- Nie usuwamy istniejących funkcji bez decyzji właściciela; przebudowa = przeprojektować i uprościć (CLAUDE.md).

## Funkcje
- Integracje R01 (2026-12-23, właściciel, głosowo): sześć napraw tak; Discord **B** (jedna wiadomość na kanale drużyny
  po każdym jej meczu); dodawanie meczów **B** (jeden ekran „Dodaj mecze”: FACEIT, Premier, Plik); scouting **B** (co grają
  rywale, jeden ban od 5 pp, „Zapisz rywala”; osobny ekran zostaje i służy do banowania w jednym lobby).
- Scouting ma dawać konkrety, które zwiększają szansę na wygraną w bieżącym lobby, **także gdy mapa jest już przypisana**
  i nic się nie banuje (2026-12-23, właściciel). Szczytowego ELO na razie nie dodajemy (2026-12-23, właściciel).
- Mniej funkcji. Każdy filtr, opcja czy przełącznik musi mieć realną potrzebę użytkownika, mało kodu i zero wpływu
  na płynność. Wątpliwe → nie dodawaj albo zapytaj (2026-12-15, szablon §7).

## Styl (cała aplikacja)
- Styl **A „Studio taktyczne”** dla wszystkich ekranów; zasady i klocki: `docs/zespol/styl/STYL.md` (2026-12-23, właściciel, głosowo).
- Dużo rzeczy ma się dać zwijać (2026-12-23, właściciel).
- Z ekranu meczu ma się dać wejść do prawdziwego replayu 2D; mapa na tym ekranie to tylko podgląd i tak się nazywa (2026-12-23, właściciel).
- Nie czekamy na wybór na kartach: działy biorą wariant, który polecają, i budują; właściciel testuje gotowe (2026-12-23, właściciel).

## Tekst i UI
- Za dużo „gadania”: zero lania wody, zero zbędnych opisów i akapitów na ekranach (2026-12-15, właściciel: „za dużo shit talku”).
- Mało tekstu na wierzchu: jedna krótka linia na blok, szczegóły pod (i) albo „Więcej ▸” (2026-12-15, szablon §7).
- Filtr, który może dotyczyć jednego albo wszystkich: przy elemencie zmienia tylko ten element, u góry ekranu zmienia
  wszystkie naraz; domyślnie nic nie jest odfiltrowane (2026-12-23, właściciel, filtr map we wtyczce FACEIT).
- Liczby mówią same: pokazujemy wartość + porównanie, nie zdanie, które ją opisuje (2026-12-15, wniosek z krytyki właściciela).
- Paleta Violet Lime, dark mode, mobile od 360 px (CLAUDE.md, decyzje z 2026-10-12).

## ML i analiza
- Model jest słabo wytrenowany: liczba z modelu pokazujemy tylko, gdy jest wiarygodna; inaczej ukrywamy, nie zgadujemy
  (2026-12-15, właściciel: „model słabo wytrenowany”).
- Rada ocenia to, co gracz mógł wiedzieć, nie widok z góry (CLAUDE.md).
- Rada o rywalu tylko wtedy, gdy potwierdza ją wynik tych rund i to, kto w nich zginął; wygrane liczymy przeciw pełnym
  zakupom. Lepiej nie dać rady niż dać fałszywą (2026-12-24, Drużyna, wniosek z ocen trenera).
