# Dział Parser i wydajność: stan (2026-12-23)

Właściciel kazał budować polecane warianty. Wszystkie 7 kart z audytu R01 jest zrobionych.

| Karta | Co jest | PR |
|---|---|---|
| `parser.predkosc` | dobra prędkość, też w starych meczach | 77 |
| `parser.granaty` | miejsce i chwila rzutu, data meczu, celność, też stare mecze | 80 |
| `parser.runda`, `parser.rating`, `parser.tryb` | runda raz, bez trenera, ekonomia po zakupach, KAST, analiza 21 → 13 s | 82 |
| `parser.wgrywanie`, `parser.kolejka` | spakowane pliki, wgrywanie do 60 min, przerwana analiza rusza sama, czas do końca, powód błędu | ten, w którym zmienił się ten plik |

## Zmierzone (4 rdzenie, 16 GB, 2 procesy)
- 5 prawdziwych dem wrzuconych naraz (84–644 MB): wszystkie gotowe w 51 s.
- Wgrywanie trwające 330 s przechodzi (wcześniej Node ucinał po 300 s).
- Zabity proces analizy: demo rusza samo, po drugim zabiciu kończy się błędem „przerwana”.

## Do sprawdzenia, gdy będzie komputer właściciela (ok. 2026-12-29)
- Czas analizy i pamięć na jego sprzęcie, dema FACEIT z dogrywką i Premier.

## Zostało
- Ten sam mecz wgrany kilka razy tworzy kopie; ucięty plik .zst nie jest wykrywany przy wgrywaniu, tylko przy analizie.

## Na następną rundę (prośby działu Raport, 2026-12-23, niepilne)
- PR 94 dodaje `Round.liveTick` (może być puste), zapisywane przez parser: zegar rundy w raporcie liczy od niego. Pilnować przy zmianach rund.
- Zapisać tick odczytu ekonomii rundy, żeby stary zapis sprzed końca zakupów rozpoznawać po nim, a nie po czasie (`recordedBeforeBuyEnd`).
- Próg pełnego zakupu brać z `FULL_BUY_CASH` w `src/lib/match/economy.ts` (po scaleniu PR 94).

## Pamięć (zgłoszenie działu ML, 2026-12-23): zrobione
- Jeden proces po kilku dużych demach dochodził do 5,4 GB: glibc nie oddaje pamięci zwolnionej przez demoparser2 (żywych danych było kilka MB).
- Demo liczy osobny proces (`analysis-process.ts`), zastępowany świeżym powyżej 1 GB. Zmierzone: najwyżej 3,0 GB na demo i nie rośnie; 5 dem naraz 53 s (było 51 s).

## Nowe dema (2026-12-30, zgłoszenie działu ML): demoparser2 0.42.3
- Demo FACEIT z 29.12.2026 nie czytało się w 0.41.3 (`EntityNotFound`), w 0.42.3 czyta się w całości.
- 5 prawdziwych starszych dem (Valve, FACEIT, ESEA, HLTV ×2): każde wywołanie parsera daje identyczne dane w obu wersjach, więc starych meczów nie trzeba przeliczać.
- Odczyt zdarzeń: 2,3–3,2 raza szybszy, 3–5 razy mniej pamięci (Nuke 644 MB: 3,3 → 1,1 s, 1,17 GB → 0,22 GB).
- Demo, którego parser nie zna, nie jest już nazywane uszkodzonym; plik zostaje i można go uruchomić ponownie.
