# Audyt: druzyna.utility
**Dziś:** tekstowe listy „Smoke A ×10” osobno w 3 miejscach (mecz drużyny, folder, rywal) plus zdania w kartach rund. Zero map, nic nie prowadzi do replayu z listy granatów.

**Słabości (sprawdzone w kodzie)**
1. `topUtility` liczy sztuki, nie rundy, bez mianownika, strony czasu i gracza (`src/lib/team/breakdown-text.ts:252`); nie widać powtarzalności ani momentu.
2. Grupowanie po nazwie calloutu lądowania, nie po punkcie: smoke w różne miejsca BS A to jedno „Smoke A” (`breakdown-text.ts:167`, `:255`).
3. `repeatedPlays` bierze wszystkie granaty rundy, też po wejściu i po plancie, i sumuje bez czasu i gracza (`breakdown-text.ts:167`).
4. Rywal i folder nazywają to samo inaczej: rywal bez `shortPlace` i stref admina („Bombsite B”), folder „B” (`src/lib/team/load.ts:381`, `rivals/[rivalId]/page.tsx:142`).

**Błędy**
- **„Skąd” jest złe.** `GrenadeEvent.throwPos` to pozycja gracza w chwili WYBUCHU, nie rzutu (`src/lib/parsers/demo-parser.ts:619`, zdarzenia `*_detonate`). Na danych testowych średnio 200 j. obok, max 395 (1045 granatów, lot ok. 1,6 s). To samo psuje linie rzutu w replayu (`replay-draw.ts:407`) i na /grenades (`grenade-viewer.tsx:170`).
- **Fałszywy zegar C4.** `thrownText` traktuje `hitS` (2 T przy bombie) jak plant (`breakdown-text.ts:237`, `:214`). W danych testowych żaden granat nie wybuchł po plancie, a ekran pokazuje „C4 0:35”.
- **„Wejście” liczy się za wcześnie.** Promień 1100 j. od bomby (`antistrat.ts:41`, `:687-697`) sięga Palace i końca Rampy na Mirage, więc granaty exec rzucane stamtąd wypadają po „wejściu”. Trzeba brać pierwszy tick na calloucie bomby (jest już w `paths.onSite`, `:732`, brak ticku).
- `thrown.s` to czas wybuchu, nie rzutu (`antistrat.ts:613`); wystarczy opisać albo dodać czas rzutu.

**Połączenie z UtilityStats.throws:** da się, klucz (mecz, runda, `detTick`, gracz) trafia 1045/1045. Koszt: 1 zapytanie na analizę, ok. 8 KB na mecz, raport większy o ok. 10–15 KB na mecz (szacunek), bump `ANTISTRAT_VERSION`. Lepiej naprawić `throwPos` u źródła z `weapon_fire` + jednorazowo uzupełnić stare mecze z `ShotEvent`: naprawia też replay i /grenades.

**Wyciąć / schować:** 3 listy „Granaty”, granaty w zdaniach kart rund, wabiki, pojedyncze rzuty (<50% rund zagrywki) pod „Rundy”.
**Brakuje w danych:** tor lotu (`trajectory` puste, łuk jest umowny); zestawy CT (dziś tylko T w `repeatedPlays`); nazwy typu „Firebox” tylko, gdy admin narysuje strefę; mecze bez zapisu 2D nie mają punktu rzutu. Kąt rzutu i technika są, więc setpos/setang możliwe później.
**Zakres: duże.** Nowe: `utility-sets.ts` (czysty, test), komponent mapy, oś, lista. Małe zmiany: `antistrat.ts`, `load.ts`, `demo-parser.ts` + backfill. Średnie: podmiana list na 3 ekranach.
