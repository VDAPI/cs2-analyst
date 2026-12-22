# Dział ML: stan (2026-12-22)

Audyt zrobiony, kod aplikacji bez zmian. Karty na stronie ocen: `ml-R01` (model, dane, wykres) i `ml-R02` (koszt, pro). Czekamy na oceny właściciela.

## Wyniki
- Dane: 400 meczów ESTA (pro CS:GO), 150 testowych, cechy liczone kodem aplikacji.
- Obecny prior: logloss 0,429, ECE 1,0 pp, AUC 0,875. Próbny LightGBM na 250 meczach: 0,419, 0,7 pp, 0,878.
- Najgorzej 1 na 1: ECE 12,5 pp (próbny 4,8). Po plancie w 1 na 1 prior zawyża szansę T o 8–15 pp (95% przedział). Eco CT 4,3 pp (próbny 1,8). Po plancie ogółem próbny jest gorszy: 1,3 zamiast 0,7.
- Koszt śmierci: mediana 37 pp w 2v1, 0,6 pp w 4–5v1. W 30% śmierci modele różnią się o ponad 5 pp.
- Przełom rundy (największy skok o ≥ 10 pp większy od drugiego): 16% rund, oba modele wskazują ten sam moment w 77% z nich.
- Szum testu: sam przypadek daje ECE (95. percentyl) 3,6 pp przy 20 meczach, 2,4 pp przy 50.
- CS2 i gracze FACEIT: niezmierzone. Baza na komputerze właściciela była niedostępna.
- Trener (`ml/cs2ml/data.py`) bierze każde wgrane demo, nie tylko pro. Regulamin i polityka prywatności nie mówią o tym jasno.
- `/api/.../findings/[id]/pro` nie usuwa powtórek: 5 „podobnych sytuacji” może pochodzić z jednej rundy.

## Propozycje (czekają na oceny)
| Id | Polecane |
|---|---|
| `ml.model` | B: nowy model na ESTA (uczenie ok. 1250, sprawdzenie ok. 300 odłożonych); wchodzi, gdy lepszy ogółem i w 1 na 1, nigdzie gorszy o > 1 pp |
| `ml.dane` | A + B: dema drużyn po zmianie regulaminu, 50 dem pro od właściciela (nie z HLTV) |
| `ml.wykres` | B: krzywa bez procentów, zaznaczony największy zwrot |
| `ml.koszt` | B: pp ukryte do testu na CS2 (też sumy w raporcie), potem jedna liczba |
| `ml.pro` | B: przycisk dopiero po sprawdzeniu na 50 demach, od 5 rund z 3 meczów |

Test na CS2: ≥ 50 meczów, ECE ogółem ≤ 3 pp, osobno 1v1 / eco / 5v5 / po plancie ≤ 5 pp; pro i gracze osobno.

## Blokada od działu Parser
Nie importować dem pro i nie uczyć na CS2 przed poprawkami parsera: prędkość w `RoundTicks` 4× za duża (u nas używa jej tylko próg ruchu w `freezeEndOf`), wznowiona runda liczona dwa razy, trener jako 11. gracz.

## Następny krok
1. Odczytać oceny (`oceny`, dokumenty `ml-R01__*`, `ml-R02__*`), notatki do `GUST.md`.
2. Nowy prior z ESTA nie zależy od parsera, więc może iść pierwszy po akceptacji.
3. Policzyć: w ilu rundach z przełomem wygrywa strona, która zyskała; ile błędów dostanie odpowiedź pro.

`audyt/`: skrypty i wyniki (ścieżki do `/tmp`, trzeba odtworzyć snapshoty: `ml/esta/to_wp.py` → `scripts/esta-snapshots.ts`), `makiety.py` generuje HTML makiet.
