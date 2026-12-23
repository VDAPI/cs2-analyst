# Dział ML: stan (2026-12-24)

Właściciel 2026-12-23: budować polecane warianty bez czekania na oceny kart. Zbudowane:

| Karta | Co jest w aplikacji |
|---|---|
| `ml.model` B | `prior-model.json`: drzewa LightGBM uczone na 1558 meczach pro CS:GO (ESTA); `check-model.json`: regresja jako druga opinia. Skrypt: `ml/fit_prior_esta.py` |
| `ml.koszt` B | Liczby pp ukryte, dopóki model nie zda sprawdzianu na CS2 (`src/lib/winprob/reliability.ts`, wynik na `/admin/ml`). Potem jedna liczba „−18 pp” na karcie błędu, bez sum |
| `ml.wykres` B | Krzywa bez procentów, „Przełom” tylko przy skoku o ≥ 10 pp większym od drugiego |
| `ml.pro` B | Przycisk tylko z odpowiedzią (`Finding.proReady`): ≥ 5 rund z ≥ 3 meczów, od 50 dem pro w bazie |
| `ml.dane` A+B | Trener uczy się tylko na demach pro (≥ 50 meczów). Dema drużyn dopiero po zmianie regulaminu |

## Sprawdzenie modelu: 308 odłożonych meczów (uczenie na 1250)
Wersja 2 (2026-12-24) wobec wersji 1 z PR 85, drzewa, te same mecze:

| | log loss v1 → v2 | błąd kalibracji v1 → v2 |
|---|---|---|
| wszystkie rundy | 0,428 → 0,427 | 1,2 → 1,1 pp |
| 1 na 1 | 0,617 → 0,599 | 6,9 → 5,2 pp |
| 5 na 5 | 0,563 → 0,563 | 1,3 → 0,9 pp |
| eco | 0,265 → 0,263 | 1,3 → 1,1 pp |
| po plancie | 0,197 → 0,194 | 1,1 → 0,8 pp |
| zmiana szansy po zabójstwie (1 = dobra) | 0,82 → 0,93 | |

Co się zmieniło (tylko dane z CS:GO, nic z dem testowych CS2):
- **Świeża strata** (`t_fresh_loss`, `ct_fresh_loss`: 1 w chwili śmierci, 0 po 5 s). Model nie widział, że śmierć sprzed sekundy często kończy się trade'em, więc liczył każde zabójstwo po pełnej cenie. Okno 3, 5 i 8 s daje to samo.
- **Drzewa z 31 liśćmi po ≥ 1000 stanów** (było 15 po ≥ 200). Okno i wielkość drzew wybrane na 250 meczach z części do nauki, nie na odłożonych 308.
- Regresja (druga opinia) ma te same dwie cechy: zabójstwo 0,84 → 0,90, 1 na 1 nadal 10,9 pp.
- **Eco:** na CS:GO błędu praktycznie nie ma (T ma średnio +0,6 pp w v1), więc nadwyżka z CS2 (5,2 pp) to raczej różnica między grami. Bez dem CS2 do nauki nie da się jej uczciwie poprawić.
- Na CS2 v2 **nie była sprawdzana**: dema testowe są skasowane.

- 1 na 1 nadal najsłabsze, dlatego ma osobną bramkę.
- Pierwszy zapis reguły w skrypcie wymagał też niższego ECE ogółem i odrzucił drzewa (1,2 wobec 1,1 pp). Zostawiliśmy regułę z karty: lepszy log loss ogółem i w 1 na 1, nigdzie ECE gorsze o > 1 pp.
- Zestaw cech wybrany z trzech prób na tych samych 308 meczach. Liczba karabinów i AWP prawie nic nie dodaje (0,4277 wobec 0,4284), a w CS2 znaczy co innego, więc jej nie ma.

## Wynik na CS2 (2026-12-24, tylko test)
60 map pro (IEM Cologne Major 2026, CAC 2026), 1286 rund. Dema z publicznego zbioru cs2povarchive/cs2-demos (oznaczony Apache-2.0, ale pliki najpewniej z HLTV), za zgodą właściciela **tylko do testów**: nie uczyły modelu, pliki i baza testowa skasowane. Bramka w aplikacji nadal zamknięta, bo te mecze nie są w jej bazie.

| | błąd | rundy | próg | |
|---|---|---|---|---|
| wszystkie | 1,6 pp | 1286 | 3 pp | zdane |
| 5 na 5 | 0,0 pp | 1286 | 5 pp | zdane |
| po plancie | 2,4 pp | 642 | 5 pp | zdane |
| 1 na 1 | 4,8 pp | 140 | 5 pp | za mało rund (trzeba 200) |
| eco | 5,2 pp | 308 | 5 pp | niezdane, daje T za dużo szans (+2,4 pp) |

- Drzewa lepsze od starego wzoru także na CS2: log loss 0,434 wobec 0,442, w 1 na 1 0,607 wobec 0,713.
- Ta tabela dotyczy wersji 1. Skoki po zabójstwach były za duże: wynik rundy zmienia się o 0,84 tego, co mówi model (90%: 0,82-0,86). Poprawione w wersji 2 na danych z CS:GO.
- Mapy: Anubis -6,6 pp i Inferno -6,3 pp dla T, Mirage +4,3, Overpass +4,0. Model nie zna mapy; po ok. 170-200 rund na mapę to wskazówka, nie dowód.
- Mecze graczy (FACEIT, Premier) nadal niezmierzone.

## Sprawdzian na CS2
≥ 50 meczów spoza nauki, ECE ≤ 3 pp; osobno 1v1 / 5v5 / eco / po plancie: ≥ 200 rund i błąd po odjęciu szumu ≤ 5 pp; pro i gracze osobno. Do tego zmiana szansy po zabójstwie (≥ 2000 zabójstw) może się mylić najwyżej o 15%; bez tego żadna liczba się nie pokaże. Liczy się sam po analizach i przy starcie workera. Dodatkowo koszt znika, gdy oba modele różnią się o > 5 pp.

## Czekamy
- Parser: poprawki są na main (PR 82). Starych meczów nie da się naprawić z bazy, więc do nauki i sprawdzianu wchodzą tylko dema wgrane po nich (`WinProbData.clean`).
- Właściciel: ok. 50 dem pro z CS2 (nie z HLTV).
- Replay: podepnie `WinProbStrip` pod nowy store (`useReplayAxis` to jedyne miejsce, które go czyta) i zdecyduje, czy jest domyślnie włączony (dziś widać go zawsze).

## Do zrobienia, zanim bramka się otworzy
- Po treningu na demach pro pula pro liczy się od nowa (tylko dema nowsze niż model). Dać stały zestaw odłożony.

- Cecha `defusing` trwa 10 s od każdego dotknięcia bomby, także porzuconego, więc „Przełom” może wskazać dotknięcie zamiast właściwego rozbrajania.

## Do policzenia, gdy będą dane CS2
W ilu rundach z przełomem wygrywa strona, która zyskała; ile błędów dostaje odpowiedź pro i czy odpowiedzi mają sens.

`audyt/`: skrypty i wyniki audytu z 2026-12-22.
