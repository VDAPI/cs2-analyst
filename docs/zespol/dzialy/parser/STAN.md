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
