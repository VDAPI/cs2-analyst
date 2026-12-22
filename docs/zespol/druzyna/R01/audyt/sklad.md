# druzyna.sklad: audyt
**Dziś:** `team/[teamId]/settings/page.tsx` + `components/team/team-settings.tsx`: 5 kart ustawień (link, „Ty w demach”, członkowie, gracze bez konta, nazwa i tag), 5 fioletowych przycisków. Statystyki graczy są na innym ekranie (`team/[teamId]/page.tsx:138-181`).
## Słabości
1. Graczy bez konta dodaje się wklejaniem SteamID64 (`team-settings.tsx:279-287`), choć nicki i ID są w demach. Podpowiedzi są tylko przy „to ja” (`:192-207`).
2. Ten sam skład jest w dwóch listach (członkowie `:225-272`, bez konta `:274-299`); nikt nie widzi „naszej piątki”.
3. Brak ról w grze, choć są policzone na mecz i stronę (`NormSample.role`).
4. Miejsc w planie nie widać na ekranie drużyny. Limit 5 kont (`billing/prices.ts:30`) nie mieści 5 graczy + trenera; miejsca idą wg daty dołączenia (`billing/state.ts:159`), bez wyboru.
5. Tabela statystyk pokazuje % trade bez próbki (`page.tsx:173`), a 4 mecze rezerwowego wyglądają jak 15.
## Błędy (z kodu, nie odtwarzane w aplikacji)
- Gracz bez konta, który dołączy z linku, zostaje też w `extraSteamIds` (`api/teams/join/route.ts:39` ich nie czyści). Po usunięciu z drużyny nadal liczy się do składu (`membership.ts`, `roster.ts:62`), zostaje w tabeli i w regule „3 osoby ze składu”.
- Przekazanie drużyny osobie bez planu Team odbiera miejsca Pro wszystkim (`state.ts:156`), a okno pyta tylko „Staniesz się trenerem” (`pl.ts:1192`).
- Członek z własnym Pro i tak zajmuje miejsce (`state.ts:157-161` nie sprawdza jego planu).
- Usunięcie siebie jako właściciela od razu wybiera następcę (`membership.ts:16-24`), też takiego bez planu; skutek jak wyżej.
## Wyciąć / schować
Pole SteamID64 → „Inny gracz” (awaryjnie: link Steam albo ID). „Ty w demach” → rozwinięty własny wiersz. Nazwa, tag, nowy link, przekazanie, opuszczenie, usunięcie drużyny → menu „…”. Opisy ról → (i). Lista drużyn: usunąć blok „Jak to działa” (`team/page.tsx:77-85`), zostawić dwa krótkie formularze.
## Braki w danych
- Brak pola „rezerwa”: liczymy sami (5 graczy z największą liczbą z ostatnich 10 wspólnych meczów = skład; remis: więcej rund).
- Przełącznik „Miejsce Pro” wymaga nowego pola w `TeamMember`. Bez niego: tylko pokazujemy, kto ma miejsce.
- Trener: rola `COACH` istnieje, ale zaproszony zawsze wchodzi jako gracz (`join/route.ts:39`). Dawny właściciel zostaje trenerem, choć gra, więc „trener” w tabeli = COACH bez wspólnych meczów.
- „Dodaj z dem”: nowe zapytanie (gracze po tej samej stronie co ≥ 2 osoby ze składu, w bibliotekach członków).
- Przy 5/5 zaproszony gracz wchodzi bez Pro. **Decyzja właściciela: 5 czy 6–7 miejsc w Team?**
## Zakres
A: średni (`settings/page.tsx`, nowy komponent zamiast `team-settings.tsx`, zapytanie w `load.ts`, role z `NormSample`, i18n; małe: join, seats + testy, 1 pole w schemacie). B: duży (dodatkowo radar i pozycje z `SideProfile.spots`; dubluje „Ustawienia CT”).
