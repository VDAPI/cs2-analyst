# integracje.steam — audyt R01 (Faza 0, bez zmian w kodzie)

Przepływ: Ustawienia → Steam (`/api/auth/link-steam` + `signIn("steam")`) → `/premier`: kod uwierzytelniający + ostatni share code
(`PUT /api/steam/history`) → „Synchronizuj” (`POST /api/steam/sync`, Steam Web API) → wiersz → „Analizuj” (tylko z linkiem
replayN.valve.net) albo „Wgraj demo” (`/upload?steam=`) → kolejka `steam-demo-download` w parse workerze → parse.

## Ustalenia
1. **Synchronizacja nigdy nie daje „Analizuj”.** `syncSteamHistory` zapisuje sam kod (`src/lib/steam/match-history.ts:110`, bez `demoUrl`);
   link do powtórki zna tylko Game Coordinator Steam, którego nie mamy. Każdy zsynchronizowany mecz kończy na „Wgraj demo”
   (`premier-client.tsx:362-374`) — automatyczne pobieranie działa tylko, gdy gracz sam wklei link, którego CS2 nie pokazuje.
2. **Lista nic nie mówi.** Wiersz = 34-znakowy share code + data dodania (`premier-client.tsx:339-342`); nawet po analizie brak mapy,
   wyniku, W/L, choć `matchId` jest (`page.tsx:46`). Gracz nie odróżni meczów.
3. **Błąd: „Historia włączona” bez klucza API.** PUT zapisuje kod przed sprawdzeniem (`history/route.ts:45-48`), a czyści go tylko
   przy `invalid_auth` (`:55`). Bez `STEAM_API_KEY` zostaje stan „włączona”, a każda synchronizacja kończy się błędem.
   Do tego tekst błędu pokazuje graczowi nazwę zmiennej środowiska (`pl.ts:506` „…(STEAM_API_KEY)…”). Strona nie wie, czy klucz
   jest (`page.tsx` nie przekazuje `integrations.steam`), więc formularz widać zawsze.
4. **Odwołany kod blokuje.** `POST /api/steam/sync` przy `invalid_auth` nie czyści kodu (`sync/route.ts:18-19`) — gracz musi
   „Wyłącz historię” i wpisać wszystko od nowa; UI dalej pokazuje „Historia włączona”.
5. **Zbędne kroki.** Włączenie historii = 2 pola (kod + share code ostatniego meczu, `premier-client.tsx:276-313`), choć share code
   ostatniego meczu można dodać zwykłym „Dodaj mecz”. Pobrany `.dem` (`match730_<matchId>_…dem`) nie jest sam przypisywany do
   wiersza — trzeba przejść przez `/upload?steam=<id>`. Ustawienia mają osobny wiersz „Premier” tylko z linkiem (`settings-content.tsx:562-569`).
6. **Zbędny tekst** (`pl.ts`): `description` „Dla chętnych: dodaj mecze Premier i matchmakingu po kodzie udostępniania. Nic nie
   pobieramy bez Twojego kliknięcia.” (:469), `addDescription` (:472), `replayUrlHint` (:478), `historyDescription` (:487),
   `removeConfirm` w natywnym `window.confirm` (`premier-client.tsx:181`). Wszystko do (i) albo do usunięcia.
7. **Drużyna:** dwóch graczy tej samej drużyny analizuje ten sam mecz Premier dwa razy i zużywa 2 limity — brak sprawdzenia
   `SteamMatch.matchId` u kolegów z drużyny (`premier.ts:48-69`). Brak oznaczenia „mecz drużyny” w liście.
8. **Wydajność:** synchronizacja do 30 kolejnych zapytań do Steam w jednym requeście HTTP (`match-history.ts:104-113`, ~10–30 s,
   bez postępu w UI). Dekompresja bz2 w czystym JS (`unbzip2-stream`, `demo-download.ts:45`) na wątku pierwszego procesu
   parsera — spowalnia równoległy parse. Wiersz „W kolejce” nie odświeża się sam (tylko `router.refresh()` po kliknięciu).
9. Drobne: pusty plik `src/lib/steam/api.ts:1`; `keepDemo` obsługiwany w API (`analyze/route.ts:45`), ale UI go nie wysyła
   (`premier-client.tsx:168`); kod uwierzytelniający trzymany jawnym tekstem (`schema.prisma:65`).

## Warianty
- **A — porządek w /premier (~150 l.).** Wiersz: mapa, wynik W/L, data meczu po analizie; teksty pod (i); karta historii ukryta
  bez klucza API, poprawione 3/4; jedno pole kodu uwierzytelniającego; przypisanie `match730_*.dem` po nazwie pliku. Ekran zostaje.
- **B — Premier jako źródło w jednym „Imporcie meczów” (~400 l., −460 l. z `/premier`).** Na `/matches` jedna sekcja z kartami
  FACEIT · Premier · Plik; zawiera całe A + zaznaczanie i „Analizuj zaznaczone” jak w FACEIT, znacznik „drużyna 4/5”, wspólny
  licznik limitu. `/premier` przekierowuje, wiersz Ustawień → jedna linia statusu Steam. Żadna funkcja nie znika, znika 1 ekran.
- **C — B + link do powtórki z Game Coordinatora (~1200 l.).** Konto-bot Steam (`steam-user` + `globaloffensive`) pobiera
  `demoUrl` dla kodów → „Analizuj” działa dla każdego meczu bez wgrywania; deduplikacja w drużynie. Nowa zależność,
  sekret konta bota, ryzyko blokady konta przez Valve.

## Rekomendacja
**B.** Problem nr 1 to rozbicie importu na 3 miejsca i lista z samymi kodami; B to naprawia, zmniejsza liczbę ekranów zgodnie
z GUST i zawiera wszystkie poprawki A. C dopiero, gdy właściciel zaakceptuje konto-bota — bez niego Premier zawsze kończy się
wgraniem `.dem`, więc ważne jest, by to było 1 przeciągnięcie pliku (auto-przypisanie po nazwie).
Makieta: `makiety/makiety.html#import-b`.

## Pytania do właściciela
1. Czy `/premier` może zniknąć z menu i stać się kartą „Premier” w „Imporcie meczów” na `/matches` (funkcje zostają, adres przekierowuje)?
2. Czy chcesz konto-bota Steam (wariant C), żeby mecze Premier analizowały się jednym kliknięciem bez wgrywania pliku?

> Kierownik: na stronie ocen FACEIT i Premier to jedna karta `integracje.import` (wspólny ekran „Dodaj mecze”). Wariant C tej karty to jedna analiza na drużynę; konto-bot Steam z wariantu C powyżej nie jest proponowane (ryzyko blokady konta). Makiety: `makiety/makiety.html#import-abc`, `#import-b`.
