# Audyt: mapy.lineupy (R01, faza 0, v3 po krytyku)

**Co jest:** `/lineups` + `?finding=` („Ćwicz lineup” z raportu), „Opanowany” (`LineupMastery`), `.cfg` ze skrótami `cs2a_1…12`.
Grupowanie (`analysis/lineups.ts:20-28`): ten sam typ i technika, start ±24 u, kąt ±1,5°, lądowanie ±90 u, min. 3 rzuty w 2 meczach.

## Najsłabsze miejsca
1. **Baza jest w praktyce pusta.** 4 mecze Mirage, 417 rzutów → 1 lineup, i to z syntetycznych dem. Prawdziwe demo (147 rzutów) → **0**. Lineupów pro: 0.
   Progi są za ciasne: jedyne trzy sposoby rzucone tu ≥ 3× mają rozrzut startu do 13, 43 i 49 u (makiety: ≤ 50 u od środka grupy).
2. **Mapa za nisko:** zaczyna się na 487 px z 760 (360 px) i 427 px z 800 (1280 px); wyżej 3 rzędy chipów i akapit (`page.tsx:138-196`).
3. **Karta nie uczy:** surowe `setpos` na wierzchu (`lineup-card.tsx:72`), „Skąd → dokąd” powtarza tytuł (`:65`), brak ustawienia i celowania.
4. **Nie wiadomo, czyj to lineup i czy działa:** `Lineup` nie ma efektu, a werdykty są w `UtilityStats`. Trenera obchodzi, kto z JEGO składu umie (`:69` pokazuje obcych).

## Błędy funkcjonalne (nie wygląd)
- **„Opanowany” gubi się:** klucz = zaokrąglona średnia grupy (`lineups.ts:132`). Symulacja na prawdziwej funkcji: **49%** z 1000 zmienia klucz między 3. a 20. rzutem.
- **`setpos` = miejsce puszczenia granatu, nie startu** (`utility.ts:485-501`); 58 ze 147 rzutów jest „w biegu”, start zwykle dużo dalej (mediana 302 u). Skoki z T Spawn są w porządku: gracz stał tam cały freeze.
- **Baza jest globalna** (`persist-utility.ts:172`, bez filtra konta): widać nicki z meczów innych użytkowników.
- **Inne nazwy w `.cfg` niż na ekranie** (`cfg/route.ts:66`, `training/persist.ts:62,85` pomijają strefy właściciela); `.cfg` po cichu ucina do 12 (`cfg.ts:41`).
- **Koszt liczony przy każdym wejściu**, rośnie szybciej niż liniowo: 100 meczów 1,4 s, 400 meczów (limit) **22 s** CPU (test syntetyczny). To samo grupowanie idzie też w błędach i `.cfg` (4 miejsca).

## Krok 0: grupy zapisane przy analizie (warunek dla A, B i C), koszt **L**
Nowy wiersz grupy (mapa, typ, technika, środek startu/kąta/lądowania, liczniki) ze **stałym id** + przypisanie rzutu do grupy, zapisywane raz po analizie meczu; ekran tylko czyta.
Rusza: schemat (2 tabele, `LineupMastery.key` → id grupy, przeniesienie starych znaczników), `lineups.ts`, `persist-utility.ts`, krok w potoku analizy (dział Parser), prawdziwe miejsce startu
(dział Analiza, `UTILITY_VERSION`), `findings/persist.ts`, `training/persist.ts`, `cfg/route.ts`, uzupełnienie starych meczów, usuwanie meczu (odjęcie z grupy), testy `utility`/`training`.

## Warianty (koszt ponad krok 0; teksty PL/EN i schemat przez WPISY)
- **A „Cel na mapie”** (gracz: *jak zasmokować Window?*). Cel → sposoby → „Stań”: ściany, odległość, kierunek, technika, kąt. „Trenuj” dla rzutu z miejsca i z wyskoku, min. 2×; w biegu / 1 próba tylko „▶ R”.
  Koszt **L**: `lineups/page.tsx` (381 linii), nowa mapa i kafel „Stań” w `components/lineups/`, filtr drużyny, obrysy map z `radary-gen-wektor.py` jako plik (dziś jest Mirage i Nuke).
- **B „Zestaw drużyny”** (trener: *co gramy i kto to umie?*). Tylko lineupy dodane przez trenera. „Umie” = ≥ 3 rzuty tym samym sposobem: tu **1 z 5**. Główna akcja „+ Dodaj lineup”.
  Koszt **L**: model `TeamLineup`, uprawnienia ownera/coacha, `lib/team/`, powiadomienie graczy.
- **C „Z meczu do zestawu”** (*co z ostatniego meczu warto powtarzać?*). **3 powtarzalne, 3 różnymi sposobami, 7 par.** Każdy rzut ma efekt. „+” tylko, gdy sposób jest jeden i działa co najmniej połowa
  (smoke bez oceny): flash Underpass 0/3 go nie ma, molotov Window 4/4 też nie, bo 2× skok i 2× bieg. Pary z miejsca lub ze skoku dostają „+” po rozwinięciu. Koszt **M** bez zapisu do zestawu, **L** z nim (model z B).

**Rekomendacja:** krok 0 → **C** (daje coś od 1. meczu i napełnia zestaw) → **A** → **B** w planie Team.
**Do decyzji właściciela:** schować opis strony, `howTo`, `cfgHint` pod (i), `setpos` i `.cfg` pod „⋯”; wyciąć „Rzucają” i „Skąd → dokąd”; „Pro” ukryte, póki pro = 0.

## Co na makietach jest prawdziwe, a co przykładem
- Jedna definicja w `lineupy-wspolne.js` dla A, B i C. Werdykty 1:1 z granatami (114/114 rzutów T: 35 działa, 40 pustych, 9 w swoich, 30 smoków bez oceny; HE od 20 HP).
- **Różnica do granatów:** tam cel = strefa calloutu (Window: 4 smoki), tu = miejsce lądowania (5, bo R5 spadł 35 u od R2, już na polu „Mid”; przycisk pokazuje „R5 … Mid”). W kodzie oba ekrany powinny brać te same grupy.
- Przykład: „Drużyna” = skład T z tego dema; 5 pozycji zestawu w B wybrałem ja. Reszta liczona z `D`.
- „Stań”: odległość do ściany z obrysu radaru (5 u na piksel), więc ok. ±0,2 m, nie co do piksela gry; do dokładnego ustawienia służy „Trenuj”. „(respawn)” = pozycja rzutu równa pozycji z freeze (R4 i R7 to dwa różne respawny).
