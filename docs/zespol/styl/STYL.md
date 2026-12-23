# Styl A „Studio taktyczne”: zasady dla wszystkich działów

Wybrany przez właściciela 2026-12-23. Wzór: `styl/R02/a/makieta.html` (zrzuty w `R02/img/`).
Klocki: `src/components/studio/` i `src/components/ui/`. Nie buduj własnych odpowiedników; brakuje czegoś, napisz do działu UI.

## 1. Układ
- Ekran to jedna powierzchnia podzielona cienkimi liniami (`--border`), nie zbiór kart. Bez cieni, bez ramki w ramce.
- Góra: `StudioHeader`, czyli co to jest, jedna wielka liczba (wynik), drobne fakty. Nic więcej.
- Najważniejsze widać na 1280 × 800 bez przewijania.
- Od 960 px szerokości ekranu studia dwie kolumny (`StudioColumns`): po lewej wnioski i liczby, po prawej obraz. Węziej jedna pod drugą.
- Listy i statystyki używają tych samych linii: `Studio` + `Panel` + tabela (`table-scroll`, `data-table`).

## 2. Zwijanie (życzenie właściciela)
- Każda sekcja to `Panel` z id `<ekran>.<sekcja>`. Stan pamiętany w ciasteczku, więc nic nie skacze po wczytaniu.
- Wyjątek: ekran z jedną sekcją (wybór meczu w Replay 2D, Raporcie, Granatach, Ekonomii; Gracze) nie ma `Panel`, bo nie ma czego zwijać. Liczba idzie do nagłówka ekranu. Gotowe klocki: `ToolScreen` i `MatchRows` w `src/components/tools/`.
- Zwinięty pasek pokazuje wynik (`summary`), nigdy opis: „1 4 · 2 3”, „R17 0:43”.
- Kolumna ze zwiniętymi sekcjami robi się paskiem 48 px i oddaje miejsce drugiej.
- Zawsze zostaje otwarta co najmniej jedna sekcja.

## 3. Mapa to podgląd, replay to replay (życzenie właściciela)
- Obrazek jednej chwili nazywa się „Podgląd” (`MomentMap` w `RoundPreview`). Nie nazywaj go replayem.
- Obok zawsze `ReplayLink`: fioletowy, z ikoną odtwarzania, otwiera tę samą rundę i chwilę. Tylko on tak wygląda.
- Runda, wniosek i podgląd mają jeden wspólny stan (`useRoundSelection`). Klik w numer rundy gdziekolwiek zmienia wszystkie trzy.

## 4. Tekst
- Wniosek = liczba, tytuł do 5 słów, kto, w których rundach, porównanie z pro. Rada do 12 słów pod (i).
- Szczegóły i „jak to liczymy”: `InfoPopover`. Bez akapitów wstępnych, bez zdań opisujących ekran.
- Pusty stan: jedno zdanie i jeden przycisk.
- Teksty przez `t()`, po polsku i angielsku.

## 5. Kolory i litery
- Kolory tylko przez tokeny. CT niebieski, T żółty, błąd czerwony, ostrzeżenie pomarańczowy, dobrze zielony.
- Limonka = wygrana, najlepsza wartość, jeden główny przycisk ekranu. Fiolet = przełącznik i wejście do replayu. Aktualna runda ma białą ramkę, rundy otwartego wniosku ramkę w jego kolorze.
- Przegrana runda jest neutralna, nie czerwona. Czerwień należy do błędów.
- Nagłówki Chakra Petch, tekst Geist 14 px, liczby Geist Mono. Najmniejszy tekst 12 px.

## 6. Telefon i dostępność
- Od 360 px, bez przewijania strony w bok. Cele dotyku 44 px (`pointer-coarse:`). Jedyny wyjątek: kafle osi 12 rund na 360 px (wąskie, ale wysokie na 84 px); te same rundy są też w strzałkach podglądu.
- Nic ważnego tylko po najechaniu. Każda ikona bez tekstu ma `aria-label`. Widoczny fokus.

## 7. Klocki
| Klocek | Do czego |
|---|---|
| `Studio` (poza `AppShell` z `inset`), `StudioHeader`, `MatchScore`, `StudioColumns` | rama ekranu |
| `Panel`, `PanelGroup` | zwijana sekcja; `PanelGroup` obejmuje sekcje ekranu bez dwóch kolumn |
| `InsightList`, `InsightSummary`, `KeyBadge` | wnioski |
| `RoundAxis`, `RoundAxisLegend`, `RoundSummary` | rundy, także dogrywki |
| `RoundPreview`, `MomentMap`, `ReplayLink` | podgląd chwili i wejście do replayu; bez `replay` tam, gdzie widz go nie otworzy |
| `useRoundSelection`, `usePanel` | wspólny stan |
| `InfoPopover`, `LinkTabs` (`@/components/ui`) | dymek (i), zakładki jako linki |

`MomentMap` przyjmuje piksele radaru 1024 × 1024: przelicz pozycje przez `makeWorldToCanvas(radarConfigFor(mapa), 1024)(x, y, z)`, przycięcie mapy daje `radarCrop(mapa)`.
