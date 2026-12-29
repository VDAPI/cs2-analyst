# Dział: Replay 2D (`replay`)

Wątek (kierownik): „Dział Replay 2D: oglądanie dem” · start 2026-12-15 · audyt R01: 2026-12-22 · budowa 2026-12-23 (`BUDOWA.md`) · druga runda szlifu 2026-12-29: karty `R04`, czekają na ocenę właściciela

## Cel
Drużyna ogląda razem demo 2D: widać całą mapę i sterowanie naraz, każdy patrzy na ten sam moment, rysuje, zapisuje wniosek i wraca do niego jednym kliknięciem. To główny powód, dla którego drużyna płaci za plan Team.

## Po przebudowie (2026-12-23)
| Co | Przed | Teraz |
|---|---|---|
| Play po otwarciu | pod ekranem | zawsze widoczny, od 360 px |
| Start rundy | 20 s freeze time | od razu 1:55, zegar jak w grze |
| Pierwsze ładowanie JS | 190 kB | 260 kB (sama rama aplikacji ok. 190), budżet podniesiony do 260 |
| Notatki | tylko wgrywający | cała drużyna, z rysunkiem |
| Wspólne oglądanie | brak | na żywo, sprawdzone na dwóch kontach |
| Klip z dowolnej chwili | brak | tak, MP4, GIF i link |


## Druga runda szlifu (2026-12-29, próg krytyka 4,5)
| Rzecz | Ocena | Najważniejsze zmiany |
|---|---|---|
| odtwarzacz | 4,5 | telefon w poziomie, cały skład zawsze widoczny, broń zamiast noża na liście, nasz wynik podkreślony |
| radar | 4,5 | podpisy omijają się nawzajem i rysunek, czasy dymów na tabliczkach |
| oś | 4,5 | godziny zgodne z zegarem, żywi obok osi, jedna głowica |
| na żywo | 4,5 | wszyscy widzą tę samą notatkę, znaczek prowadzącego na telefonie, „Zakończyć wszystkim?” |
| rysunek | 4,4 | długie zdanie, licznik, niezapisane szkice przeżywają odświeżenie |
| klip | 4,5 | link otwiera tylko swoje sekundy, obrazek linku z numerami |
| Akcje | 4,5 | lista z ostatnich 30 meczów, jeden odtwarzacz |

**Rysunek nie doszedł do 4,5.** Pięć ocen z rzędu dało 4,1–4,4: układ jest gotowy, a krytyk za każdym razem znajdował w kodzie rzadkie sytuacje, w których ginie praca. Trzy ostatnie (zapis przed wczytaniem listy, odłożony szkic w klipie, zmiana notatki w klipie) są naprawione i mają testy, ale tej wersji krytyk już nie oceniał.

Znane, świadomie zostawione:
- Telefon: małe cyfry (10–11 px) na mapie; przy długim zdaniu na niskim telefonie narzędzia przykrywają kawałek osi.
- Dwie notatki z jednej chwili: na mapie stoi jedna, druga jest na liście; pasek rund nie pokazuje, w której rundzie czeka szkic.
- Klip za graczem: link oddaje pozycje wszystkich dziesięciu graczy w swoich sekundach (kadr pokazuje mniej).
- „Spray w próżnię 9” bez jednostki: `src/lib/findings/detect.ts`, plik działu Analiza.

Do sprawdzenia przez człowieka: płynność na PC właściciela, oglądanie na żywo w pięć osób, prawdziwe demo z Nuke, Vertigo albo Train, wysłanie klipu WebM.

Tabela i lista błędów niżej to stan sprzed przebudowy.

## Stan przed przebudową (zmierzone 2026-12-22)
Prawdziwe demo Mirage (10 rund, `data/przyklad/de_mirage-przyklad.dem`), wersja produkcyjna, Chromium w chmurze bez karty graficznej.

| Co | Dziś | Wniosek |
|---|---|---|
| Przycisk Play po otwarciu replay | y = 1080 px przy oknie 1280×800, 1140 px przy 1366×768 i 1920×1080 | na komputerze zawsze pod ekranem, trzeba przewinąć |
| Play na telefonie 360×780 | y = 731 px, pod dolnym menu | zasłonięty |
| Początek każdej rundy | 20 s freeze time bez ruchu (runda 3: 20 z 90 s) | puste 22% oglądania |
| Zegar | replay: 0:26 od startu z freeze; opis błędu: „o 1:49” | dwa różne zegary dla tej samej chwili |
| Prędkość 4× | naprawdę 3,75×; przy 4× wolniejszym procesorze 3,1–3,4× | pętla gubi resztę czasu na każdej próbce (`replay-viewer.tsx`, `lastTickTimeRef.current = time`) |
| Próbki ruchu | co 32 ticki (2 na sekundę), w bazie są co 4 | pozycja: błąd mediana 4,5 u, p95 17 u (mało); kierunek patrzenia: p95 22,5° (widać) |
| Próbki co 8 ticków | pozycja p95 2,5 u, kierunek p95 5,5°, 55 KB zamiast 18 KB (gzip) na rundę | warto |
| Płynność | 60 kl./s; przy 4× wolniejszym procesorze i bez GPU 11–20 kl./s | drugi wynik zaniżony brakiem GPU, do zmierzenia na PC właściciela |
| JS w trakcie odtwarzania | 40–70 ms na sekundę | kod nie jest wąskim gardłem, przepisywanie silnika niepotrzebne |
| Otwarcie replay / zmiana rundy | 1,8 s (z 1,5 s czekania w skrypcie) / 0,2 s lokalnie | dobrze |
| Znaczniki błędów na osi | 545 w meczu, 32–99 na rundę; 276 z nich to „hałas” | oś nieczytelna, znaczniki się nakładają (cel dotyku 16 px) |
| Lot granatów | zawsze prosta linia 1 s przed wybuchem; naprawdę smoke 1,4–7,9 s (mediana 2,9), flash i HE ok. 1,75 s | granat pojawia się znikąd, rzut nie jest pokazany w chwili rzutu |
| Pole widzenia | stożek 1400 u przechodzi przez ściany, wszystkie 10 naraz | tło w plamach, sugeruje, że ktoś widzi przez ścianę |
| Wynik w nagłówku | „2 : 8” w kolorach CT i T | drużyny zmieniają strony, kolor strony przy wyniku meczu myli |
| Nicki w dużym podglądzie | ucięte do „Tra…”, „-…” | nazwa broni zabiera miejsce |
| Rysowanie | brak; tylko pinezka z tekstem. Pełne narzędzia są w tablicy taktyk (`board-draw.ts`) | kod do użycia ponownie już jest |
| Notatki | pisze tylko osoba, która wgrała demo; koledzy z drużyny widzą jej pinezki na mapie, ale bez treści; publiczny link do momentu treść pokazuje | brak pracy drużynowej |
| Wspólne oglądanie | brak; jest tylko link do momentu i playlista rund w adresie | największa luka wobec celu |
| Klipy | tylko z listy: highlighty gracza i błędy; z dowolnego momentu replay klipu nie da się zrobić | brak drogi z replay do klipu |

Dwa widoki tego samego replay (zwykły i „Duży podgląd”) powielają układ i sterowanie: `replay-viewer.tsx` 882 linie, `playback-controls.tsx` 412.

## Zasady dla wszystkich rzeczy działu
- Zegar jak w grze (1:55 w dół, po podłożeniu 0:40), jeden w całej aplikacji. Replay startuje po freeze time.
- Szansa wygranej z modelu nie jest osią replay, dopóki dział ML nie uzna jej za wiarygodną (`GUST.md`).
- Kolory CT/T tylko dla strony w danej rundzie, nigdy dla drużyny w całym meczu.
- Makiety w obecnych kolorach Violet Lime; po wyborze przewodnika stylu (dział UI) dostosowujemy.

## Budżety
| Ekran / rzecz | JS na kliencie | Dane rundy (gzip) | Płynność |
|---|---|---|---|
| `/replay/[matchId]` | ≤ 260 kB pierwsze ładowanie, czyli ok. 70 kB ponad ramę aplikacji (dziś 260) | ≤ 60 KB | 60 kl./s na PC właściciela, 4× = 4,0× (±1%) |

## Rzeczy
| Id | Pliki (tylko te rusza) | Stan |
|---|---|---|
| `replay.odtwarzacz` | `replay/[matchId]/{replay-viewer,playback-controls,kino-layout}.tsx`, `src/stores/replay-store.ts` | R01, polecam A Scena, krytyk 4,0 |
| `replay.wyglad` | `src/lib/canvas/{replay-draw,palette,radar}.ts` | R01, polecam B Transmisja, krytyk 4,0 |
| `replay.os` | oś w `playback-controls.tsx` (do wydzielenia) | R02, polecam C Stan 5v5, krytyk 4,0 |
| `replay.rysowanie` | `moment-tools.tsx`, `src/lib/canvas/board-draw.ts` | R01, polecam B Rysunek z notatką, krytyk 4,2 |
| `replay.wspolne` | nowe pliki, `playlist-bar.tsx` | R01, polecam C Momenty i na żywo, krytyk 4,0 |
| `replay.klipy` | `src/lib/clips/{clip,export,load}.ts`, `clip-render.ts`, `finding-clip*.tsx` | R01, polecam C Ostatnie 10 s i uchwyty, krytyk 4,2 |
| `replay.highlighty` | `src/lib/clips/highlights.ts`, `src/app/(dashboard)/clips/` | R02, polecam A Lista i jeden odtwarzacz, krytyk 4,0 |
Krytyk: `krytyk`, rubryka `docs/ZESPOL.md` §5, średnia ≥ 4/5 i nic < 3 przed stroną ocen.

## Do zrobienia przy budowaniu (po wyborze właściciela)
- **Błędy znalezione w kodzie, niepoprawione:**
  - `weaponDisplayName` (`src/lib/utils/formatters.ts:115`) zamienia `m4a1` na „M4A1-S”, a to M4A4 (tak ma `weapons.ts:7`).
  - Promień smoke'a to stałe 34 px bez względu na skalę mapy (`replay-draw.ts:179`); na Nuke wychodzi 238 u.
  - Nick rysuje się razem z graczem, więc następny żeton go zakrywa; podpisy blisko siebie nachodzą, także w klipach (zgłosił też dział Raport: przykładowe demo, R8 1:34, „Desert Eagle · 64 HP” na nicku rywala). Nicki rysować po wszystkich żetonach i odsuwać od siebie, wspólnie dla replay i klipów.
  - Szukanie istniejącego linku pomija `from`/`to` (`api/shares/route.ts:92`); link może tworzyć tylko osoba, która wgrała demo (`:51`).
  - Klip dłuższy niż 30 s jest ucinany od początku: 4 z 29 akcji gubią część zabójstw.
  - `/api/matches/[id]/kills` nie zwraca SteamID.
- **Od innych działów:** miejsce rzutu granatu i jego czas naprawia Parser (`parser.granaty`). Gęstsze próbki (`replay-store.ts:137`, dziś 32) zmieniamy my.
- **Dla działu Analiza:** `throwFor` (`utility.ts:438`) myli dwa szybkie flashe jednego gracza; `missed_trade` pojawia się też przy śmierci od HE (R6).
- **Wspólna funkcja `moments`** (jedna śmierć = jedna nazwa błędu) dla listy i osi: wzór w makiecie `mock/os/os3.js`.
- **Reguła „!” na osi:** ostatni poważny błąd gracza swojej drużyny w 2 s przed śmiercią od strzału, gdy rywali było najwyżej o 2 więcej. Sprawdzić na stronie T i na innych meczach.
- **Na żywo:** próba SSE + Redis lokalnie: 6 odbiorców, 120/120 wiadomości, mediana 4–6 ms. Limit `write` (120 na 10 min) jest za mały dla prowadzącego, potrzebna osobna reguła.

## Gdzie co leży
- Karty: `R01/karty.json`, `R02/karty.json`, obrazy `karty/*.jpg` obok.
- Makiety i zestaw do makiet (`makiety.tgz`), pełne zrzuty 2× (`zrzuty/`) i nagranie `wyglad-b-ruch.mp4`: `/mnt/project-files/zespol/replay-R01/`.
