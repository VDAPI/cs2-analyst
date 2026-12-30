# Dział ML: stan (2026-12-30)

Właściciel 2026-12-23: budować polecane warianty bez czekania na oceny kart. Zbudowane:

| Karta | Co jest w aplikacji |
|---|---|
| `ml.model` B | `prior-model.json`: drzewa LightGBM uczone na 1558 meczach pro CS:GO (ESTA); `check-model.json`: regresja jako druga opinia. Skrypt: `ml/fit_prior_esta.py` |
| `ml.koszt` B | Liczby pp ukryte, dopóki model nie zda sprawdzianu na CS2 (`src/lib/winprob/reliability.ts`, wynik na `/admin/ml`). Potem jedna liczba „−18 pp” na karcie błędu, bez sum |
| `ml.wykres` B | Krzywa bez procentów, „Przełom” tylko przy skoku o ≥ 10 pp większym od drugiego |
| `ml.pro` B | Przycisk tylko z odpowiedzią (`Finding.proReady`): ≥ 5 rund z ≥ 3 meczów, od 50 dem pro w bazie |
| `ml.dane` A+B | Trener uczy się tylko na demach pro (≥ 50 meczów). Dema drużyn dopiero po zmianie regulaminu |

## Sprawdzenie modelu na CS:GO
Wersja 2 (2026-12-24, w aplikacji) wobec wersji 1 z PR 85. Walidacja krzyżowa na wszystkich 1558 meczach: każdy ocenia model, który go nie widział (`wersja-2/walidacja.py`, wynik w `walidacja.txt`).

| | log loss v1 → v2 | błąd kalibracji v1 → v2 | zmiana szansy po zabójstwie potwierdzona wynikami (1 = cała) |
|---|---|---|---|
| wszystkie rundy | 0,421 → 0,419 | 0,8 → 0,8 pp | 0,82 → 0,94 |
| 1 na 1 | 0,613 → 0,601 | 5,7 → 4,7 pp | 0,94 → 0,94 |
| 5 na 5 | 0,559 → 0,558 | 0,3 → 0,4 pp | 0,83 → 0,93 |
| eco | 0,255 → 0,253 | 0,6 → 0,5 pp | 0,79 → 0,91 |
| po plancie | 0,201 → 0,199 | 1,0 → 0,9 pp | 0,80 → 0,93 |

Przedział 90% dla 0,94 (wszystkie): 0,93-0,94, n = 240 452 zabójstwa. Na 308 odłożonych meczach: zabójstwo 0,82 → 0,93, 1 na 1 6,9 → 5,0 pp, eco 1,3 → 1,2 pp. Tych 308 meczów oglądaliśmy już wiele razy, także zanim zapadła decyzja o nowej cesze, więc wiarygodniejsza jest walidacja (zawiera je też, razem z 250 meczami, na których wybraliśmy okno i drzewa; przy takiej różnicy to nie zmienia wniosku).

Co się zmieniło (tylko dane z CS:GO, nic z dem testowych CS2):
- **Świeża strata** (`t_fresh_loss`, `ct_fresh_loss`: 1 w chwili śmierci od wroga, 0 po 5 s albo gdy nie ma już kto pomścić). Model nie widział, że śmierć sprzed sekundy często kończy się trade'em, więc liczył każde zabójstwo po pełnej cenie. Okno 3, 5 i 8 s daje to samo.
- **Drzewa z 31 liśćmi po ≥ 1000 stanów** (było 15 po ≥ 200). Okno i wielkość drzew wybrane na 250 meczach z części do nauki (`wersja-2/wybor-ustawien.txt`). Plik modelu: 259 → 375 KB, tylko na serwerze.
- Niewykorzystany trade porównujemy ze stanem, w którym trade padł w połowie okna 3 s.
- Śmierć, po której model daje własnej drużynie większą szansę: 0,6% zabójstw, o ponad 1 pp 0,05%. Taki koszt jest obcinany do 0.
- **Eco bez istotnej poprawy.** Na 1558 meczach CS:GO model nie faworyzuje tam żadnej strony (+0,1 pp w v1, +0,2 w v2, też osobno dla eco T i eco CT). Nadwyżka T z CS2 (+2,4 pp) wynika więc najpewniej z różnic między grami i bez dem CS2 do nauki nie da się jej uczciwie usunąć.
- Zostaje odchylenie: 1 na 1 po plancie daje T +2,4 pp za dużo [+1,0; +3,9], a w eco CT zabójstwo nadal jest zawyżone (0,89).
- Na CS2: poprawka zabójstw działa, patrz „Wersja 2 na CS2”.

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
- Ta tabela dotyczy wersji 1. Skoki po zabójstwach były za duże: wynik rundy zmienia się o 0,84 tego, co mówi model (90%: 0,82-0,86). W wersji 2: 0,94 na CS:GO, 0,96 na CS2 (inne mecze, niżej).
- Mapy: Anubis -6,6 pp i Inferno -6,3 pp dla T, Mirage +4,3, Overpass +4,0. Model nie zna mapy; po ok. 170-200 rund na mapę to wskazówka, nie dowód.
- Mecze graczy (FACEIT, Premier) nadal niezmierzone.

## Wersja 2 na CS2 (2026-12-30, tylko test)
19 meczów najwyższego poziomu z grudnia 2026, 422 rundy, 2619 zabójstw. Tylko do testów: nie uczyły modelu, dema skasowane, bramka w aplikacji nadal zamknięta. Wynik: `sprawdzian-cs2/wynik-2026-12-30.txt`.

- **Zabójstwo: 0,96 (90%: 0,92-1,00)**, wersja 1 miała 0,84 na innych 60 meczach. Mieści się w progu 15%.
- Wszystkie rundy: ECE 2,5 pp, bez odjęcia szumu. Próg to 3 pp, ale sprawdzian wymaga 50 meczów, więc to **nie jest zdany sprawdzian**.
- Eco: T +0,4 pp (-2,6 do +3,0) na 103 rundach, czyli nie widać przewagi z poprzedniego testu, ale próba jest za mała, żeby ją wykluczyć.
- 1 na 1: 66 rund, za mało na ocenę.
- Mecze to 8 razy Mirage, brak Inferno i Nuke. Wszystkie z historii jednego gracza, więc składy się powtarzają.

## Sprawdzian na CS2
≥ 50 meczów spoza nauki, ECE ≤ 3 pp; osobno 1v1 / 5v5 / eco / po plancie: ≥ 200 rund i błąd po odjęciu szumu ≤ 5 pp; pro i gracze osobno. Do tego zmiana szansy po zabójstwie (≥ 2000 zabójstw) może się mylić najwyżej o 15% razem z niepewnością (cały przedział 90%), a sytuacja z ≥ 500 zabójstwami musi mieć ≤ 15% także sama (tu bez przedziału). Zdany sprawdzian zamyka się dopiero 30% ponad progiem, żeby liczby nie migały. Koszt braku dropu (`no_drop`) zostaje ukryty, bo wartości karabinu nic nie sprawdza. Liczy się sam po analizach i przy starcie workera. Dodatkowo koszt znika, gdy oba modele różnią się o > 5 pp.

## Czekamy
- Parser: poprawki są na main (PR 82). Starych meczów nie da się naprawić z bazy, więc do nauki i sprawdzianu wchodzą tylko dema wgrane po nich (`WinProbData.clean`).
- Właściciel: ok. 50 dem pro z CS2 (nie z HLTV).
- Replay: podepnie `WinProbStrip` pod nowy store (`useReplayAxis` to jedyne miejsce, które go czyta) i zdecyduje, czy jest domyślnie włączony (dziś widać go zawsze).

## Do zrobienia, zanim bramka się otworzy
- Koszt niewykorzystanego trade'u liczymy ok. 1,5 s po trade'zie, a sprawdzian zabójstw mierzy samą chwilę śmierci. Zmierzyć go osobno.
- 1 na 1 nie dostanie własnego testu zabójstw: to ok. jedno zabójstwo na mecz, a próg to 500. Chroni je tylko test poziomu szansy.
- Trener na demach CS2 (`ml/cs2ml/train.py`) wybiera model po samym log loss. Dodać tę samą regułę zabójstw co w `fit_prior_esta.py`, zanim ruszy nauka na CS2.
- Po treningu na demach pro pula pro liczy się od nowa (tylko dema nowsze niż model). Dać stały zestaw odłożony.

- Cecha `defusing` trwa 10 s od każdego dotknięcia bomby, także porzuconego, więc „Przełom” może wskazać dotknięcie zamiast właściwego rozbrajania.

## Do policzenia, gdy będą dane CS2
W ilu rundach z przełomem wygrywa strona, która zyskała; ile błędów dostaje odpowiedź pro i czy odpowiedzi mają sens.

`audyt/`: skrypty i wyniki audytu z 2026-12-22.
