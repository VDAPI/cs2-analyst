# mapy.heatmapy v3: audyt i kierunek A + B (C odłożone)
## Co jest
`/heatmaps` (lista), `/heatmaps/[matchId]`, `/heatmaps/map/[mapName]`: jeden `HeatmapExplorer` (361 linii), plamki KDE + kropki. Filtry: zabójstwa/śmierci, strona, gracz, a na mapie zbiorczej lista meczów. API 25–41 ms, 7 kB (mecz) / 38 kB (4 mecze), bez poziomego scrolla.
## Najsłabsze miejsca (zmierzone na meczu 2:8, 64 zabójstwa)
1. **Skala kłamie.** Jeden punkt daje 0,57 skali (102/180), dwa w tym samym miejscu 0,91 = czerwone „dużo” (`heatmap-layer.ts:63,75`).
   „Dużo” to więc 2 zabójstwa, a legenda „mało–dużo” nie ma liczb (`heatmap-explorer.tsx`, `img/teraz/heatmapy-mecz-1280.webp`).
2. **Brak odpowiedzi.** Zabójstwa i śmierci są w osobnych widokach, więc bilansu pozycji nie da się odczytać. A to 5–10, B 1–4.
3. **Swoi z rywalami.** „Wszyscy gracze” = obie drużyny; filtr drużyny nie istnieje. Na mapie zbiorczej lista ma 30 nazwisk (31 opcji).
4. **Brak czasu.** Nie ma fazy rundy ani pierwszego starcia, a tu jest najmocniejszy sygnał meczu: pierwsze zabójstwo CT 1–8.
5. **Kolor odwrotnie.** Nasze zabójstwa są czerwone (`tone: "mistake"`), śmierci szare; limonkowa obwódka = HS, nigdzie nie opisana.
6. **Zbiorcza: wybór meczów po datach**, bez rywala i nazwy; brak „ostatnie 10”. 360 px: filtry pod mapą, poza pierwszym ekranem.
## Błędy funkcjonalne (osobno)
- Nuke/Vertigo/Train: ekran rysuje tylko górny radar i nie czyta `MAP_CONFIGS.lower`, więc zdarzenia z dołu trafiają na górę (z kodu; brak takiego meczu do testu).
- Drużyna nie otworzy heatmapy meczu wgranego przez kolegę: strona woła `ownMatchWhere` bez `allowTeam`, API sprawdza `userId` (replay 2D to umie).
- Stałe 180 w `heatmap-layer.ts` nie zależy od liczby meczów, więc zbiorcza zalewa się czerwienią (przykładowe dema powtarzają te same 8–13 pozycji, więc obraz z tego konta przesadza).
## Wyciąć / schować
- Martwy kod: `heatmap-overlay.tsx` (1 linia komentarza), `src/lib/analysis/heatmap.ts` (nikt nie importuje). Schować: przełącznik „pojedyncze zdarzenia” i licznik HS → do widoku „Punkty”. Obecna heatmapa **zostaje** jako „Punkty”.
## Jedna reguła koloru w całej aplikacji
Dziś `spotVerdict` (`src/lib/team/spot-stats.ts:22-31`) koloruje od 4 zdarzeń stałym progiem. Nowa: od **10 pojedynków** i tylko gdy cały
przedział **90%** (Wilson) leży po jednej stronie **średniej** (drużyny lub gracza: ta mapa i strona). `spotVerdict` dostaje średnią, stałe `SPOT_*_RATIO`
znikają, więc `/players` (`spots-table.tsx`) i heatmapa mówią to samo; tam kolorów ubędzie. 90%, bo przy 12 strefach 80% daje do ok. 2 fałszywych
kolorów, 90% do ok. 1, a 95% gasi nawet Market 5–22 (górna granica 36,7% przy średniej 35,9%). W tym meczu: A 5–10 = 33% przy średniej 36% to „bez wyraźnej różnicy”, nie problem.
## Kim są „Nasi”
1. Drużyna użytkownika: `teamSideInMatch` (≥ 3 ze składu, `team/roster.ts`). 2. Bez drużyny: strona, po której grał jego połączony Steam.
3. Nie ma go w meczu (demo rywala, konto bez Steam): zamiast „Nasi | Rywal” dwa składy pod nazwami graczy, bez zgadywania. Zbiorcza: najczęstszy skład z `detectTeams`.
## Maska stref (kształty na mapie)
Liczona **raz na mapę i poziom** z pól calloutów i stref właściciela (te mają pierwszeństwo), trzymana w pamięci (klucz: mapa + poziom + wersja stref). Zmiana filtra tylko przemalowuje gotową maskę (22 ms). Bez `ctx.filter` (w Safari niepewny): rozmycie to 3 przebiegi średniej ruchomej, tak liczy już makieta.
Koszt 1024 px: 115–265 ms na komputerze, **1,06 s przy 4× wolniejszym CPU**, więc w aplikacji: 512 px albo gotowa maska z serwera, poza pierwszym rysowaniem. Każda strefa = tylko największy kawałek; strzępy piętra pod spodem zostają tłem. Liczby biorą się z calloutu zdarzenia, nie z maski (58 z 64 zdarzeń
leży w swoim kształcie; z Underpass 1 z 3, bo biegnie pod Short), więc klik w kropkę musi iść po callout, nie po piksel.
## Warianty
- **A „Bilans stref”** (`heatmapy-a` = ostatnie 10, `heatmapy-a2` = ten mecz): z których pozycji wygrywamy pojedynki, a z których nie.
  Jeden mecz: same liczby W–P, jaśniej = więcej pojedynków. 10 meczów: kolor względem średniej. Przełącznik łączy dwa istniejące adresy. Koszt **L**, w 2 krokach:
  (1) **M**: nowy `analysis/duel-zones.ts`, oba API (305 linii: pary W–P, „Nasi”, `allowTeam`), lista, `spot-stats.ts` (dział Drużyna) i `spots-table.tsx` (Raport);
  (2) **M**: maska i rysowanie stref w `src/lib/canvas/` (Replay, przez WPISY, wspólne z calloutami), `heatmap-explorer.tsx` (361 linii), poziomy Nuke, PL/EN.
- **B „Skąd giniemy”** (`heatmapy-b`) = **ten sam ekran po „Zobacz 10 śmierci”**, nie osobny widok: ten sam nagłówek i strefa, „‹ Bilans stref” wraca.
  A 5–10: strzały z Mid 3, z A i Con po 2, z Palace, Jungle i Short po 1; miu miu 4/10, trade 1/10; druga kolumna = skąd rywal trafia nas na całej mapie (Mid 9 z 41).
  Każda śmierć otwiera replay. Rywal żółty (T), nasi niebiescy (CT), czerwieni brak, bo to nie ocena. Koszt **M** po A: dane z kroku (1), linie w `src/lib/canvas/`.
- **C „Gdzie stoimy o 1:45”**: odłożone (makieta v2 bez zmian). Koszt **L**, zakres nakłada się na `druzyna.ustawienia`.
## Rekomendacja: A, a po kliknięciu strefy B; C w następnej rundzie
A odpowiada w 5 s i nie udaje pewności, B jest „dlaczego” dla strefy. Uzgodnić z `druzyna.katy` (te same liczby na gracza). Kolejność: błędy funkcjonalne → A(1) → A(2) → B. Domyślnie ostatnie 10 meczów: w jednym próg 10 przechodzi 1 strefa z 14.
## Uwagi do makiet
- **`heatmapy-a` to przykład** (oznaczony na ekranie): prawdziwy mecz × 9, odsetki ściągnięte do średniej (3 wirtualne pojedynki). Dowodzi wyglądu, nie wyniku.
- `a2` i B: wszystkie liczby z `D`, czas = `clock`, trade w oknie 3 s jak `TRADE_WINDOW_S`. „Nasi” = CT z dema; T wyłączone, bo drużyny nie zmieniły stron.
- A, a2 i B mają wspólny kod (`heatmapy-wspolne.js/.css`). Kontrolki są rysunkiem. 360 px: gracz, runda i „Punkty” pod „Filtry”, nazwa strefy na mapie tylko gdy się mieści.
