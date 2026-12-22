# integracje.faceit: audyt R01 (bez zmian w kodzie)

Przepływ: Ustawienia → połącz (popup OAuth) → /matches „Synchronizuj FACEIT” → lista na dole /matches → checkbox albo „Pobierz i analizuj” → bez Downloads API: /upload?faceit= (pobierz ręcznie, wrzuć) → /queue → raport.

## Ustalenia
**Błędy i ryzyka**
- Synchronizacja zawsze z `force: true` (`src/components/faceit-sync-trigger.tsx:29`), więc 1-godzinny cooldown z `src/lib/faceit/sync.ts:6,145` nigdy nie działa z UI; chroni tylko limit 20/10 min.
- Sync widzi tylko 20 ostatnich meczów, bez stronicowania (`src/lib/faceit/api.ts:34`, `sync.ts:157`): po przerwie >20 meczów starsze nigdy nie trafiają do historii. Komentarz „re-scan 30 days” jest nieaktualny (`src/app/api/faceit/sync/route.ts:30`).
- Pętla N+1 i sekwencyjna: `findUnique` + `getMatchDetails` na każdy mecz po kolei (`sync.ts:172-198`), pierwszy sync = 20 kolejnych wywołań. Mecz bez wyniku (np. anulowany) pobiera szczegóły przy **każdym** syncu (`sync.ts:181-189`).
- `getMatchHistory`/`getMatchDetails` nie mają timeoutu ani obsługi 429 (`api.ts:42,68`), w przeciwieństwie do `dataGet` (`api.ts:92`); logują pełny URL i `demo_url` przy każdym wywołaniu (`api.ts:41,66,77`).
- Błąd sync = cisza: `if (!res.ok) return;` i pusty `catch` (`faceit-sync-trigger.tsx:31,39`); przy częściowych błędach tylko „(błędy: N)”.
- /matches ładuje **całą** historię FACEIT bez limitu i renderuje każdy wiersz (`src/app/(dashboard)/matches/page.tsx:61-67,284`); każdy wiersz w toku ma własny `setInterval` 2,5 s (`src/components/faceit-download-button.tsx:44`).
- Historia jest pod listą przeanalizowanych meczów i paginacją (`matches/page.tsx:279-283`): po 15+ analizach sekcji nie widać bez przewijania.
- Odłączenie konta zostawia wszystkie wiersze `FaceitMatch` (`src/app/api/faceit/unlink/route.ts:15-19`), lista dalej się pokazuje.
- „Pobierz i analizuj” po sukcesie idzie na `/matches/<id>`, nie na raport (`faceit-download-button.tsx:57`).
- Cały picker, sync i przycisk mają polski tekst na sztywno, bez `t()` (PL/EN, §5 pkt 3) i kolor `rgba(255,85,0,0.25)` zamiast tokenu (`faceit-history-picker.tsx:286`, `upload-client.tsx:379`).

**Zbędny tekst / kroki / opcje**
- Akapit: „Automatyczne pobieranie dem z FACEIT nie jest jeszcze dostępne. Po wybraniu meczów pokażemy pokój każdego meczu, żebyś mógł pobrać demo i je wrzucić.” (`faceit-history-picker.tsx:193`).
- „Wybierz mecze do analizy. Zostało X z Y analiz w tym miesiącu · do Z naraz” (`:141`), „Zaznaczyliśmy mecz z FACEIT. Kliknij „Analizuj zaznaczone”…” (`pl.ts:172`), „Zachowaj pliki demo (domyślnie usuwane po analizie)” (`:311`).
- Dwie drogi do tej samej akcji w każdym wierszu: checkbox + „Analizuj zaznaczone” **i** „Pobierz i analizuj” (`:252,291`); drugi pomija „Zachowaj demo”.
- Trzy listy rozwijane (mapa, wynik, okres 7/30/90) przy liście ~20 meczów (`:145-178`); okres jest zbędny (lista i tak jest od najnowszych).
- Bez Downloads API: przejście na osobny ekran /upload ze slotami (`src/app/upload/upload-client.tsx:349-394`), zamiast upuścić plik w wierszu meczu.
- Przeanalizowane mecze znikają z listy FACEIT (`matches/page.tsx:114`), więc gracz nie widzi „co już zrobione”.

**Czego brakuje drużynie**
- Każdy członek analizuje ten sam mecz osobno: deduplikacja tylko w obrębie użytkownika (`src/app/api/uploads/route.ts:112-118`). 5 osób = 5 parsowań i 5 z limitu.
- Brak informacji „to mecz składu” (≥ 3 z rosteru): roster jest w `details.teams.*.roster`, który sync już pobiera (`sync.ts:52`), ale go nie zapisuje (`prisma/schema.prisma:925-946`).
- Brak „kolega już to przeanalizował → otwórz raport” mimo że `teamCanSeeMatch` istnieje (S17).

## Warianty
**A. Sprzątanie (~150 linii).** Ten sam układ; znika przycisk w wierszu (zostaje checkbox + jeden CTA), akapity skrócone do 1 linii lub pod (i), filtr okresu usunięty, teksty przez `t()`. Sync sam przy wejściu (bez `force`, cooldown działa), timeout + 429 w API, stronicowanie historii (`offset`), lista ucięta do 30 + „Pokaż starsze”.

**B. Sekcja „Do analizy” na górze /matches (~450 linii + 1 pole w schemacie).** A plus: FACEIT jako zwarta karta nad listą meczów (nick, „sync 4 min temu”, ↻), filtry jako chipy (mapy z liczbami, W/P, „Skład”), wiersz = mapa, wynik, data, status (gotowe / analiza % / Raport ▸ / brak dema). Przeanalizowane zostają z linkiem do raportu. Bez Downloads API wiersz ma „1. Demo ↗ 2. upuść .dem” (upload w miejscu, /upload?faceit= zostaje jako adres). Sync zapisuje roster (`FaceitMatch.rosterIds`), stąd chip „Skład 4/5” i „Raport ▸ Ola”, gdy mecz przeanalizował już ktoś z drużyny (przez `teamCanSeeMatch`, bez nowego parsowania). „Zachowaj .dem” pod (i) w pasku akcji.

**C. Import składu (~1000 linii, schemat + praca w tle).** B plus: jedna analiza meczu na drużynę (liczona raz, widzą wszyscy), widok /team z historią FACEIT wszystkich członków, sync metadanych w tle co kilka godzin dla połączonych kont, webhook demo-ready → powiadomienie „demo gotowe”. Pobieranie dem dalej tylko na kliknięcie.

## Rekomendacja
**B.** Usuwa duplikaty i tekst (gust: mniej opcji, liczby same), naprawia wszystkie błędy z listy i daje drużynie to, co najważniejsze (widać mecze składu i raport kolegi zamiast drugiej analizy) bez zmiany modelu limitów. C zmienia zasady planów i limitów, więc wymaga decyzji właściciela; B jest pod C krokiem w tę stronę. Makieta: `makiety/makiety.html#import-b`.

## Pytania do właściciela
1. Czy mecz drużyny ma być analizowany i liczony z limitu **raz na drużynę** (wariant C), czy każdy gracz osobno jak teraz?
2. Czy usuwamy przycisk „Pobierz i analizuj” z każdego wiersza (zostaje zaznacz + jeden przycisk „Analizuj N”)?

## Korekty po krytyku (v2)
- Raport kolegi dałby 404 (`report/[matchId]/page.tsx`), dlatego wiersz „od Oli” prowadzi do `/matches/<id>/team`.
- B to osobny ekran „Dodaj mecze” w miejscu `/upload`; `/matches` zostaje dla statystyk i przeanalizowanych meczów.
- Awaria FACEIT zwraca 200 z `errors`, więc gracz widzi zielone „Brak nowych meczów (błędy: 1)”; cisza jest tylko przy innym statusie lub braku sieci.
