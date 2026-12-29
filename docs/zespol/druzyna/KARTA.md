# Dział: Analiza drużyny (`druzyna`)

Wątek (kierownik): „Dział Drużyna: analiza zespołu” · stan: runda R03 (szlif do progu 4,5) zbudowana 2026-12-29, czeka na ocenę właściciela

## Cel
Drużyna w jednym miejscu widzi swoje rundy, ustawienia CT, utility i błędy zespołu, a na pół godziny przed meczem wrzuca kilka dem rywala i od razu wie, co zagra.
To główny powód zakupu planu Team.

## Co jest
Oceny niezależnych krytyków na próg 4,5, runda R03 (prawdziwe dema 9z, Nuke i Inferno). Ostatnie małe poprawki po tych ocenach nie były oceniane ponownie.

| Ekran | Adres | Krytyk |
|---|---|---|
| Przegląd | `/team/<id>` | 4,5 |
| Mecze | `/team/<id>/matches` | 4,5 |
| Rywale (wrzucanie dem, grupy) | `/team/<id>/rivals` | 4,4 |
| Ściąga na rywala | `/team/<id>/rivals/<id>` | 4,4 |
| Analiza mapy: ustawienia, zagrywki, utility, pojedynki, rundy | `/team/<id>/map`, `/team/<id>/rivals/<id>/map` | 4,4 / 4,3 / 4,2 / 4,3 / 4,2 |
| Mecz drużyny | `/matches/<id>/team` | 4,3 |
| Taktyki: lista / edytor / obsada / pokaz | `/team/<id>/boards` | 4,2 / 4,4 / 4,5 / 4,6 |
| Skład i zaproszenia | `/team/<id>/settings` | 4,2 |

Czego brakuje do 4,5: ekrany z dużą liczbą rzeczy naraz (utility, rundy, lista taktyk) wymagają chwili czytania; na 360 px podpisy w edytorze nachodzą na siebie, gdy gracze stoją blisko; przy jednym demie rywala wiele liczb to małe próby. Budżet (płynność) krytyk ocenił tylko z kodu.

`/team-analysis` zostaje tylko dla kont, których starych folderów nie da się przenieść do drużyny; reszta trafia do Rywali.

## Zasady, których się trzymamy
- Wejście na bombę = plant albo pojedynek na bombie, nie „blisko bombsite'u” (stąd brały się fałszywe „Rush”).
- Rada (strzałka) tylko, gdy potwierdza ją ponad połowa z co najmniej 6 prób. Inaczej sam fakt.
- Rada musi wynikać z przebiegu rund: kto wygrał, kto i gdzie zginął, jaki zakup miał przeciwnik. „Wchodźcie we dwóch” wypadło, bo w tych rundach dwóch wchodzących i tak ginęło. Wzorce: `src/lib/team/habits.ts`.
- Wygrane rywala liczą się przeciw pełnym zakupom („vs full”), nie przeciw eco.
- Jeden granat = jeden ułamek, jedna nazwa i jedna godzina na wszystkich ekranach (`nadeUse`, `nadeNames`).
- Pojedynki oceniane względem średniej drużyny, od 10 pojedynków i tylko gdy różnica jest pewna na 90%.
- Mała próba to ułamek („3/6”) i dopisek, procent dopiero od 8 prób.
- Zmiana wyniku raportu = podbicie `ANTISTRAT_VERSION`. Testy ekranów: `scripts/team-tests/`.

## Nie sprawdzone
- Dema prawdziwego rywala właściciela (sprawdzone publiczne dema 9z: dwa dema w 42 s); Vertigo i Train na prawdziwym demie.
- Wspólna praca na jednej taktyce przez kilka osób naraz; wysyłka na prawdziwy Discord.
- Płynność na komputerze właściciela.

## Dalej
1. Oceny właściciela, poprawki rzeczy < 80.
2. Vents i inne miejsca o tej samej nazwie na dwóch piętrach Vertigo sprawdzić, gdy będzie demo.

## Do innych działów
- Analiza: w `roles.ts` „anchor” łapie za szeroko; `tactics.ts` ma okno trade'u 3 s, a raport drużyny 5 s.
- Konto/Parser: `library.ts` prognoza „gotowe za” nie zna obciążenia maszyny.
- UI: litera „S” na osi rund znaczy force, a na taktykach smoke (`studio/round-axis.tsx`, `studio/rounds.ts`).
- Własne długi: `team/stats.ts` `afterPlant` liczy fragi po końcu rundy; `listTotals` bez testu.
