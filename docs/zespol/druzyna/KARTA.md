# Dział: Analiza drużyny (`druzyna`)

Wątek (kierownik): „Dział Drużyna: analiza zespołu” · stan: runda R02 zbudowana (2026-12-23), czeka na test właściciela

## Cel
Drużyna w jednym miejscu widzi swoje rundy, ustawienia CT, utility i błędy zespołu, a na pół godziny przed meczem wrzuca kilka dem rywala i od razu wie, co zagra.
To główny powód zakupu planu Team.

## Co jest (wszędzie wariant A z rundy R01)
| Ekran | Adres | Krytyk |
|---|---|---|
| Przegląd | `/team/<id>` | 4,0 |
| Mecze | `/team/<id>/matches` | 4,0 |
| Rywale (wrzucanie dem, grupy) | `/team/<id>/rivals` | 4,0 |
| Ściąga na rywala (pistolety, full, „Uważajcie na”, plan meczu, druk) | `/team/<id>/rivals/<id>` | 4,0 |
| Analiza mapy: ustawienia, zagrywki, utility, pojedynki, rundy (nasza i rywala) | `/team/<id>/map`, `/team/<id>/rivals/<id>/map` | 4,0 / 4,0 / 3,8* / 4,0 / 4,0 |
| Mecz drużyny | `/matches/<id>/team` | 4,2 |
| Taktyki: lista / edytor / pokaz | `/team/<id>/boards` | 4,2 / 3,8* / 4,2 |
| Skład i zaproszenia | `/team/<id>/settings` | 4,0 |

\* Wskazany przez krytyka błąd poprawiony po ocenie (dwa granaty o tej samej nazwie; numer gracza zmieniał się między krokami), bez kolejnej oceny.

`/team-analysis` zostaje tylko dla kont, których starych folderów nie da się przenieść do drużyny; reszta trafia do Rywali.

## Zasady, których się trzymamy
- Wejście na bombę = plant albo pojedynek na bombie, nie „blisko bombsite'u” (stąd brały się fałszywe „Rush”).
- Rada (strzałka) tylko, gdy potwierdza ją ponad połowa z co najmniej 6 prób. Inaczej sam fakt.
- Pojedynki oceniane względem średniej drużyny, od 10 pojedynków i tylko gdy różnica jest pewna na 90%.
- Mała próba to ułamek („3/6”) i dopisek, procent dopiero od 8 prób.
- Zmiana wyniku raportu = podbicie `ANTISTRAT_VERSION`. Testy ekranów: `scripts/team-tests/`.

## Nie sprawdzone
- Prawdziwe dema rywala wrzucone przez właściciela; dolne poziomy Nuke/Vertigo/Train na prawdziwym demie.
- Wspólna praca na jednej taktyce przez kilka osób naraz; wysyłka na prawdziwy Discord.
- Błąd hydracji `useId` (React/Next, w dev komunikat w konsoli, w produkcji bez objawów): ok. 2 na 50 wejść z opóźnianymi plikami JS.

## Dalej
1. Oceny właściciela, poprawki rzeczy < 80.
2. Kolejka dem rywala: czas do gotowości z `getQueueItems` (`readyInS`), Parser to udostępnia.
3. Nuke i Vertigo: miejsce o tej samej nazwie na obu piętrach (np. Vents) dostaje w raportach drużyny jedną wspólną pozycję CT. `ctSpotOf(map, place, level)` zna już piętro (Mapy, PR 104), ale pozycje w raporcie go nie niosą: `antistrat.ts` (`ctx.ctSpot`), `plays.ts`, `prep.ts`, `map-view.ts`, `match-view.ts`, `breakdown-text.ts`. Zrobić razem ze sprawdzeniem na prawdziwym demie Nuke i podnieść `ANTISTRAT_VERSION`.
