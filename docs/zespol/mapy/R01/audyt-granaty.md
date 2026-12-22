# Audyt `mapy.granaty` v3 (/grenades, /grenades/[matchId])

**Jest:** mapa z linią na każdy granat, filtry typ / runda / strona / gracz, tabela graczy, lista rzutów, link do replayu.
Dowody: `img/teraz/granaty-mecz-*.webp`, mecz `cmxz35ml…` (Mirage, 10 rund), `grenade-viewer.tsx` = GV.
## Najsłabsze miejsca
1. **Spaghetti:** 147 kresek i 147 kół naraz (GV:166-200), bez nazw miejsc. Nie widać ani „co”, ani „skąd dokąd”.
2. **Brak werdyktu:** HE i molotov bez obrażeń = „bez efektu”, smoke zawsze „zasłona” (GV:480-487), a `UtilityStats` już wie:
   107 rzutów bez smoków: 46 działa, 50 pustych, 11 w swoich (HE od 20 HP). Flash w swoich i śmierć z granatami nie istnieją na tym ekranie.
3. **Lista 147 pozycji** (166 przycisków, 727 słów, GV:423); klik na liście zaznacza rzut na mapie, która jest już poza ekranem.
4. **Kolory się gryzą:** HE i „błąd” to ten sam czerwony (`globals.css:53,70`). Makiety: kształt = typ, kolor = werdykt.
5. **Mobile:** strona 2150 px wysokości, mapa 326 px bez etykiet, kółka 3-6 px. Ucięte „OBRAŻE…” (GV:462).
6. **Drużyna:** jeden mecz naraz, bez powtarzalności między rundami. Trener nie zobaczy „ten sam flash, 5 razy pusty”.
## Błędy funkcjonalne (nie wygląd)
- **Skąd = źle.** `throwPos` to pozycja gracza w chwili WYBUCHU, nie rzutu (`demo-parser.ts:619`, `user_X` z eventu detonacji).
  Zmierzone: mediana błędu 237 u, max 1151 u, **44 ze 147 rzutów ma inny callout startu**. Dotyczy też replayu
  (`replay-draw.ts:407`) i `from` w anti-stracie (`antistrat.ts:617`). `UtilityStats.throws` ma poprawne miejsce (147/147 dopasowane).
  Naprawa: brać start z `throws` (S, bez ponownego parsowania); docelowo parser liczy z `weapon_fire` (dział Parser).
- **Kolega z drużyny dostaje 404:** `page.tsx` filtruje po `upload.userId`, replay i `/matches/[id]/team` używają `allowTeam`.
- `trajectory` zawsze puste (`demo-parser.ts:621`), 26 ze 147 torów odchyla się > 15° od celownika. Prawdziwy tor: `parseGrenades`, dział Parser (M), nie blokuje.
- Decoye znikają bez informacji (GV:79); błąd API wygląda jak „Brak granatów” (GV:116, brak `r.ok`).
- **Detektor smoków nic nie mówi:** 40/40 „działa”, bo wystarczy jedna zasłonięta linia wróg–nasz ≤ 3500 u w ciągu 18 s, liczona też przez ściany (`utility.ts:532`).
  Do naprawy (dział Analiza) smoke na ekranie jest neutralny i poza sumą.
- **HE za 1 HP „działa”** (`utility.ts:716`, `enemyDmg > 0`). Próg w makietach ≥ 20 HP: 4 z 34 HE zmienia werdykt (1, 7, 8, 17 HP; T: 3 z 24).
  W kodzie: ≥ 20 HP **albo zabójstwo tym HE** (w tym meczu jedyne ma 47 HP), stała obok `BLIND_MIN_S`, podbicie `UTILITY_VERSION`.
## Wyciąć / schować
Lista 147 rzutów → tylko rzuty wybranego celu. Tabela graczy → w filtrze „Bez efektu” (dane zostają). Akapit pod mapą → usunąć.
## Warianty (dane prawdziwe, drużyna T: 84 rzuty oceniane + 30 smoków neutralnych)
- **A „Cele”** (`granaty-a`): gdzie lądują granaty i ile działa: **35 działa + 40 puste + 9 w swoich = 84**. Pierścień i pasek = werdykt, wiązka = skąd (≥ 3 rzuty),
  klik w cel = kto, skąd, czym, w których rundach; reszta mapy przygasa. Tu: Underpass 1/7, trzy razy ten sam pusty flash IMI Negev z Alley (R6–R8).
  Poniżej 5 rzutów sama liczba. 360: runda, gracz i typ pod „Filtry ▾”.
  Koszt **L**: przepisany `grenade-viewer.tsx` (515 linii), API `matches/[id]/grenades` (dołącza `UtilityStats`), nowy czysty
  `src/lib/analysis/utility-verdict.ts` + test, `page.tsx` (`allowTeam`). Wspólne przez WPISY: `messages/{pl,en}.ts`, zrzuty e2e; etykiety bez nakładania w `src/lib/canvas/`.
- **C „Bez efektu”** (`granaty-c`) = **ten sam ekran A z filtrem**, nie osobny widok: **49 z 84** (40 pustych + 9 w swoich; flash 28, HE 17, molotov 4),
  **$12 300 z $23 200** rzuconych. Kieszeń osobno w kolumnie gracza ($1000), poza sumą. Smoki wyłączone. Tu: na Mid 11 z 16 bez efektu, 10 z nich rzucił 123.
  Koszt **M po A**: przełącznik, ceny (`GRENADE_PRICE`), `unusedUtilityValue`, tabela graczy; bez nowego API.
- **B „Runda w czasie”:** odłożone, przekazane do działu **Replay** (`replay.os`): to samo okno czasu i ikony; my dajemy werdykt i paczki (wybuchy co ≤ 4 s, ≥ 4 granaty). Makieta zostaje z v2, ze starym progiem HE.
**Rekomendacja: A z filtrem C jako jeden ekran.** Odpowiada na „gdzie, skąd, czy działa” i „kto marnuje”, skaluje się na wiele meczów (te same cele, więcej rzutów).
## Kolejność
1. „Skąd” z `UtilityStats.throws` (S, naprawia też replay i anti-strat). 2. Detektor smoków i próg HE (M, dział Analiza, `UTILITY_VERSION`). 3. Ekran A. 4. Filtr „Bez efektu” (C). B: dział Replay.
**Styk z `druzyna.utility`:** wspólne `utility-verdict.ts`, ikony typów i `<UtilityTargetsMap>` (mapa z A) w `src/components/maps/`; my = jeden mecz, Drużyna = wiele.
## Uczciwość makiet
A i C rysuje jeden plik `granaty-wspolne.js` (te same rzuty, werdykty, mianowniki); sumy celów i graczy sprawdzone skryptem: 35 + 49 = 84, koszt $12 300 w obu przekrojach.
Miejsce i zegar rzutu z `D.nades`. Werdykty i $ w kieszeni z `UtilityStats` tego meczu wpisane w JS, próg HE przeliczony z `dmg`. Bez „przykładów”.
Flash działa = ≥ 1 s łącznie u wrogów i więcej niż u swoich; molotov = obrażenia, wróg przy ogniu albo info o nim. 2 rzuty lądują poza strefami (są w „+n miejsc”).
Kółka na 360 px mają 25–32 px, w kodzie pole dotyku min. 36 px. C na 360 przewija się w dół (reszta celów poniżej zrzutu).
