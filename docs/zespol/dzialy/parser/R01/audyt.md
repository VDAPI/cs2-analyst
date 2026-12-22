# Audyt działu Parser, R01 (2026-12-22, bez zmian w kodzie)

Dema: 5 plików z publicznego zestawu testowego awpy (github.com/pnxenopoulos/awpy-fixtures, `manifest.json`): valve mirage 13:0 (84 MB),
faceit mirage 16:14 (438 MB), esea dust2 6:13 (408 MB), hltv inferno 13:10 (539 MB), hltv nuke 13:11 (644 MB). Tylko do pomiarów;
prawa do użycia w produkcie lub treningu ML nie sprawdzone. Serwer: 4 rdzenie, 15 GB RAM. Skrypty: `pomiary/`.

## Pomiar czasu (`npm run bench:parse`)
| Demo | rundy | czas | szczyt RAM |
|---|---|---|---|
| valve | 13 | 4,3 s | 0,6 GB |
| faceit | 30 | 21,2 s | 2,0 GB |
| esea | 19 | 17,5 s | 1,7 GB |
| inferno | 23 | 23,5 s | 2,2 GB |
| nuke | 25 (powinno 24) | 22,5 s | 2,4 GB |

- 12 wywołań parsera = 14,6 z 21,2 s (faceit). Cztery małe odczyty (ekonomia, ekwipunek przy śmierci, miejsca, rangi) w jednym: 4,5 → 1,4 s (inferno 5,5 → 1,5 s).
- Powtórka co 4 ticki 6,8–8,2 s; co 2 ticki 14,6 s; co 1 tick w jednym przebiegu 102 s. Każdy tick tylko w walce: ok. +3,7 s.
- `parse-processes.ts` zakłada ok. 1 GB na proces, w praktyce 2,0–2,4 GB.

## Dane: błędy (na kartach)
1. Prędkość w `RoundTicks` 4× za duża (`replay-data.ts`): demoparser2 dzieli przez 1 tick, próbki są co 4. Dekoder może dzielić stare bloby. Po poprawce findings 4784 → 4104. Testy tego nie łapią, bo fixture podaje prawdziwe prędkości.
2. Runda wznowiona liczona 2× (`demo-parser.ts:126`): zostawić ostatni `round_end` dla danego `total_rounds_played`, odrzucić śmierci na ticku `round_start`. 11 sztucznych zgonów.
3. Trener jako 11. gracz (`demo-parser.ts:95`), psuje clutche.
4. `kast = 70` na sztywno (`demo-parser.ts:712`). Sam prawdziwy KAST: 28 z 50 graczy ±0,05 lub więcej, maks. 0,40.
5. `throwPos` = pozycja przy wybuchu (`demo-parser.ts:619`): mediana 194 j., 49% ponad 200. `duration` dymów i ognia puste.

## Dane: poza kartami (do następnej rundy)
- `weapon_reload` niewiarygodny (FACEIT 362 z 412 zdarzeń to granat lub nóż, nuke 0): liczyć z amunicji w klatkach.
- Oślepienia: nuke 0 zamiast 84, na pozostałych 27% za dużo (próg 1 s + `flashDuration`).
- Ekonomia czytana na końcu freezetime (`demo-parser.ts`, ok. l. 196–211), a kupuje się jeszcze ok. 20 s. Klasa zakupu drużyny zmienia się w 10 z 220 stron-rund.
  Zgłoszenie działu Raport (demo `de_mirage-przyklad.dem`): u jednego gracza R9 3600 $ i sprzęt 200 $, po 20 s 50 $ i 3750 $; stąd fałszywe „śmierć z niewydaną kasą”.
  Propozycja: czytać stan po końcu czasu na zakupy albo przy pierwszym kontakcie, jeśli był wcześniej. Można dołączyć do poprawki „Wynik i skład”, bo to ten sam odczyt.
- Data meczu = data analizy. Brak indeksu `roundId` na Kill, GrenadeEvent, BombEvent.
- Ten sam mecz od 5 graczy = 5 kopii; w bazie lineupów udaje 5 meczów. Mecz zajmuje średnio 3,9 MB.
- Nikt nie sprząta plików po nieudanych analizach (także RODO przy nieudanym kasowaniu).
- Przeliczanie starych meczów po zmianie parsera: karta `parser.wstecz` odpadła u krytyka (za dużo dubluje dane z bazy). Najpierw ustalić, czego brakuje.

## Dobre
K/D/A i HS% zgodne z grą (poza sztucznymi zgonami), ADR zgodny z FACEIT/ESEA/HLTV, strony i dogrywka poprawne, pozycje i prędkość strzałów dokładne, bomby zgodne.

## Do sprawdzenia później
- Na PC właściciela (dostęp ok. 2026-12-29): prawdziwy czas analizy, jego dema FACEIT i Premier.
- Dema, których brak: poddanie, podmiana gracza, boty, druga dogrywka, wingman, restart w środku rundy.
- Ucięcie wysyłania po 5 min na działającej stronie (dziś: kod + próba na atrapie). Awaria workera w trakcie analizy.
