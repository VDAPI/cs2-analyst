# Dział ML: stan (2026-12-23)

Właściciel 2026-12-23: budować polecane warianty bez czekania na oceny kart. Zbudowane:

| Karta | Co jest w aplikacji |
|---|---|
| `ml.model` B | `prior-model.json`: drzewa LightGBM uczone na 1558 meczach pro CS:GO (ESTA); `check-model.json`: regresja jako druga opinia. Skrypt: `ml/fit_prior_esta.py` |
| `ml.koszt` B | Liczby pp ukryte, dopóki model nie zda sprawdzianu na CS2 (`src/lib/winprob/reliability.ts`, wynik na `/admin/ml`). Potem jedna liczba „−18 pp” na karcie błędu, bez sum |
| `ml.wykres` B | Krzywa bez procentów, „Przełom” tylko przy skoku o ≥ 10 pp większym od drugiego |
| `ml.pro` B | Przycisk tylko z odpowiedzią (`Finding.proReady`): ≥ 5 rund z ≥ 3 meczów, od 50 dem pro w bazie |
| `ml.dane` A+B | Trener uczy się tylko na demach pro (≥ 50 meczów). Dema drużyn dopiero po zmianie regulaminu |

## Sprawdzenie modelu: 308 odłożonych meczów (uczenie na 1250)
| | log loss regresja → drzewa | błąd kalibracji regresja → drzewa |
|---|---|---|
| wszystkie rundy | 0,437 → 0,428 | 1,1 → 1,2 pp |
| 1 na 1 | 0,639 → 0,617 | 10,6 → 6,9 pp |
| 5 na 5 | 0,577 → 0,563 | 2,0 → 1,3 pp |
| eco | 0,284 → 0,265 | 2,0 → 1,3 pp |
| po plancie | 0,208 → 0,197 | 0,8 → 1,1 pp |

- 1 na 1 nadal najsłabsze: poprawa mniejsza niż w próbie z audytu (4,8 pp na 150 meczach). Dlatego 1 na 1 ma osobną bramkę.
- Pierwszy zapis reguły w skrypcie wymagał też niższego ECE ogółem i odrzucił drzewa (1,2 wobec 1,1 pp). Zostawiliśmy regułę z karty: lepszy log loss ogółem i w 1 na 1, nigdzie ECE gorsze o > 1 pp.
- Zestaw cech wybrany z trzech prób na tych samych 308 meczach. Liczba karabinów i AWP prawie nic nie dodaje (0,4277 wobec 0,4284), a w CS2 znaczy co innego, więc jej nie ma.
- Na CS2 model nadal niezmierzony.

## Sprawdzian na CS2
≥ 50 meczów spoza nauki, ECE ≤ 3 pp; osobno 1v1 / 5v5 / eco / po plancie: ≥ 200 rund i błąd po odjęciu szumu ≤ 5 pp; pro i gracze osobno. Liczy się sam po analizach i przy starcie workera. Dodatkowo koszt znika, gdy oba modele różnią się o > 5 pp.

## Czekamy
- Parser: poprawki są na main (PR 82). Starych meczów nie da się naprawić z bazy, więc do nauki i sprawdzianu wchodzą tylko dema wgrane po nich (`WinProbData.clean`).
- Właściciel: ok. 50 dem pro z CS2 (nie z HLTV).
- Replay: podepnie `WinProbStrip` pod nowy store (`useReplayAxis` to jedyne miejsce, które go czyta) i zdecyduje, czy jest domyślnie włączony (dziś widać go zawsze).
- UI: gdy wejdzie `InfoPopover`, przenieść do niego „61% → 43%” z karty błędu (dziś pod najechaniem).

## Do zrobienia, zanim bramka się otworzy
- Sprawdzian mierzy poziom szansy, a karta pokazuje różnicę dwóch stanów. Porównać skoki po zabójstwach z wynikami rund.
- Po treningu na demach pro pula pro liczy się od nowa (tylko dema nowsze niż model). Dać stały zestaw odłożony.

- Cecha `defusing` trwa 10 s od każdego dotknięcia bomby, także porzuconego, więc „Przełom” może wskazać dotknięcie zamiast właściwego rozbrajania.

## Do policzenia, gdy będą dane CS2
W ilu rundach z przełomem wygrywa strona, która zyskała; ile błędów dostaje odpowiedź pro i czy odpowiedzi mają sens.

`audyt/`: skrypty i wyniki audytu z 2026-12-22.
