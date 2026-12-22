# Audyt: integracje.scouting (R01, faza 0, bez zmian w kodzie)

Zakres: `src/lib/scouting/` (550 l.), `(dashboard)/scouting/` (618 l.), `api/scouting/route.ts`, `FaceitApiCache`.
Porównanie: `/team/[teamId]/rivals` + `src/lib/team/antistrat.ts` (anti-strat z dem, rywal = `TeamRival.steamIds`).

## Ustalenia
1. **Wejście i koszt.** Link/ID pokoju → `parseRoomInput` (dobre, testowane). Zimny scouting = **31 zapytań** Data API
   (1 pokój + 10 graczy × profil/stats/20 ostatnich), 12 naraz (`scout.ts:19`, 4 graczy × 3). TTL: pokój 60 s,
   profil 6 h, stats 1 h, ostatnie mecze 20 min (`cache.ts:9-15`); 404 też w cache, błędy nie. Limit 20/10 min na
   użytkownika. Komentarze mówią „~30” i „~40” (`rate-limit.ts:32`) — drobna niespójność. Koszt OK.
2. **Siła map to głównie szum.** FACEIT dobiera po ELO, więc winrate każdego gracza dąży do ~50%; różnice map
   rzędu 1–4 pp przy sumie 5 solo-historii nie znaczą nic, a ekran pokazuje je jak pewnik (`±1 pp`, pasek, „Banujcie
   w tej kolejności”). Brak progu pewności i brak oznaczenia „mało meczów” (GUST: liczbę z modelu tylko gdy wiarygodna).
   Silniejszy, darmowy sygnał nie jest użyty: **mapy, których 4–5 graczy nie zagrało w ostatnich 20 = ich permaban**.
3. **Nie widzi drużyny jako drużyny.** „Mecze” w tabeli to suma lifetime 5 graczy (`scouting-view.tsx:490`), nie
   mecze razem. Nie wykrywa premade (wspólne mecze w ostatnich 20 — do sprawdzenia, czy `games/cs2/stats` zwraca
   `Match Id`). Dla produktu „głównie dla drużyn” to największa luka.
4. **Brak mostu do anti-strat.** Profil FACEIT ma `games.cs2.game_player_id` (SteamID64), a `TeamRival` to lista
   SteamID — jednym kliknięciem dałoby się zapisać rywala i od razu podpiąć jego dema. Dziś to dwa światy;
   scouting siedzi już w grupie „Drużyna” (`nav-items.ts:110`), ale niczego z drużyną nie dzieli.
5. **Błędy / ryzyka danych:**
   - `scouting-view.tsx:63` — gdy gracza nie ma w pokoju, „nasza” = faction1 po cichu; veto liczy się dla losowej strony.
   - `scouting-view.tsx:372` — „Wy 52% · rywale 49%” to wynik z karą i ściąganiem, nie winrate, a wygląda jak winrate.
   - `analysis.ts:261-262` — ostatnie 20 meczów liczone drugi raz (celowo), więc przy 1–3 meczach na mapie forma
     waży tyle co lifetime; razem z pkt 2 daje fałszywą precyzję.
   - „Trwa veto”: Data API nie podaje bieżących banów, więc „kto banuje pierwszy” jest ręczny, a pokój (TTL 60 s)
     łapie tylko końcowy pick — ekran obiecuje więcej niż wie.
   - Zero i18n: cały widok, błędy API i `scout.ts:79` („Drużyna 1”) po polsku na sztywno (PL/EN w rubryce §5.3).
6. **Zbędny tekst (do wycięcia lub pod (i)):**
   - `page.tsx:11` „Wklej link do pokoju meczu FACEIT. Pobierzemy statystyki 10 graczy (mapy, winrate, K/D, forma)
     i podpowiemy, co banować. Bez pobierania dem.”
   - `view:110` „Link skopiujesz z paska adresu pokoju meczu na FACEIT. Działa w trakcie veto, w trakcie meczu i po nim.”
   - `view:253` „Nie ma Cię w tym pokoju (albo konto FACEIT nie jest połączone), więc wybierz stronę ręcznie.”
   - `view:276-278` akapit „Siła mapy to winrate graczy … banują mapę najlepszą dla Was.”
   - `view:490` „Mecze to suma meczów 5 graczy na mapie (w nawiasie: z ostatnich 20 meczów każdego).”
   - Powtórzenia: ELO/poziom rywala 2× (OpponentCard i TeamCard), mapy rywala 3× (veto, „Mapy rywali”, tabela).
7. **Czytelność.** 6 bloków pod sobą; odpowiedź („co banować, co zostanie”) jest, ale ginie wśród tabeli 7 kolumn
   (na 360 px przewijana) i dwóch pełnych kart składów. Własny skład rozwinięty, choć drużyna zna siebie.

## Warianty
- **A — Dopieszczenie w miejscu.** `/scouting` zostaje; 3 bloki (pasek meczu, Veto, Rywal), tabela i własny skład
  pod (i), wycięte akapity, i18n, próg szumu (< 2 pp szare), „mało meczów”, permaban z ostatnich 20, poprawka faction1.
- **B — A + „Rywal z FACEIT” w dziale Drużyna.** Jak A, plus wykrycie premade, przycisk „Zapisz jako rywala”
  (SteamID z FACEIT → `TeamRival`) i licznik dem/anti-strat tego rywala. Adres `/scouting` działa dalej (link z
  rozszerzenia i `?room=`); w nawigacji wpis pod „Drużyna › Rywale”.
- **C — Jeden ekran rywala.** Scouting znika jako osobny ekran: `/team/[id]/rivals/<rywal>` ma dwa źródła (FACEIT
  i dema), `/scouting` przekierowuje. Najmniej ekranów, ale wymaga drużyny do szybkiego scoutingu solo i jest
  de facto usunięciem ekranu — tylko za zgodą właściciela.

## Rekomendacja
**B.** Daje drużynie to, czego dziś brak (premade, permabany, przejście do anti-strat z dem), nie usuwa ekranu i
nie wymaga decyzji o wycięciu; gracz solo dalej wkleja link. Praca dzielona: Integracje — logika i ekran scoutingu;
`druzyna.rywale` — przyjęcie rywala z FACEIT (wpis w `nav-items.ts` i endpoint zapisu przez WPISY).
Makieta: `makiety/makiety.html#scouting-b`.

## Pytania do właściciela
1. Czy scouting ma zostać osobnym wpisem w menu (B), czy całkiem wejść w ekran rywala w Drużynie (C)?
2. Czy pokazywać sugestię veto, gdy różnice są w granicach szumu, czy wtedy tylko „permabany rywala” i skład?

## Korekty po krytyku (v2)
- Próg szumu 5 pp, nie 2 pp. B nie pokazuje pełnej kolejności banów, tylko występy (5 graczy × 20 meczów), ban przy różnicy ≥ 5 pp i mapy z 0 występów.
- „Permaban” → „nie grają”: Data API nie podaje historii banów. Te same mecze graczy z jednej grupy liczą się kilka razy.
- Zapis rywala tylko dla właściciela i trenera (API zwraca 403 reszcie). Zmienia się też `suggestVeto`, nie tylko widok.
