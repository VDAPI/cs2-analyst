# druzyna.panel: audyt
**Dziś:** `team/[teamId]/page.tsx` + `lib/team/stats.ts`: 8 kafelków, tabela map, tabela graczy, 8 kart „Najczęstsze błędy”, 10 meczów. 1730 px / 2450 px (telefon). Zero map, zero linków do rund.
## Słabości
1. Lista błędów nie jest drużynowa: sortuje surową liczbę zdarzeń graczy (`stats.ts:338`), nie waży ich wagą z `catalog.ts` ani normą, więc zawsze wygrywa „bieg przy wrogu” (w teście 303 = 56 na 10 rund). Bez rund i replayu (`load.ts:262` pomija `roundNumber`, `tick`).
2. 8 równych kafelków bez punktu odniesienia i trendu (`page.tsx:89-98`); 7% trade'u wygląda tak samo jak 83% pistoletów. Norma trade'u istnieje (`norms/reference.ts:43`), nie jest użyta.
3. Małe próbki bez ostrzeżenia: 1 mecz na mapie i retake 2/4 mają taki sam procent jak 60 meczów.
4. Liczone, ale niepokazane: otwarcia i wykorzystane trade'y drużyny (`stats.ts:139-140`; strona ich nie używa).
5. Mecz z listy otwiera replay od rundy 1 (`page.tsx:222`), nie analizę meczu drużyny.
## Błędy (potwierdzone w kodzie, nie odtwarzane w aplikacji)
- Jeden zły force drużyny = do 5 „błędów” (`tactics.ts:848-852`, pętla po graczach), a `stats.ts` je sumuje. Licznik „Force w złym momencie” jest zawyżony nawet 5×.
- Remis znika z tabeli map: `stats.ts:217-218` liczy tylko W i L, `page.tsx:124` pokazuje „1–1” przy 3 meczach.
- Retake liczy każdą rundę CT z podłożoną bombą, także świadomy save (`stats.ts:233`); anti-strat save już odróżnia (`antistrat.ts:842`). Ten sam zespół ma więc dwa różne wyniki retake.
- Panel czyta zapisane `findings`/`tactics` bez sprawdzenia wersji (`load.ts:261-262`); po korekcie roli (`corrections.ts:66`) albo podbiciu wersji pokazuje stare dane, dopóki ktoś nie otworzy raportu.
## Wyciąć / schować
Kafelki → pasek formy + „Na trening”. „Najczęstsze błędy” → 3 rzeczy drużynowe. Tabela graczy → zakładka Skład (przenieść, nie usuwać). Lista meczów → zakładka Mecze (tu słupki formy i wyniki przy mapach).
## Zasada „Na trening”
Nasz % vs % rywali w tych samych meczach (dane 10 graczy są w bazie; bez ML i norm). Min. 20 prób (w B, na jednej mapie, min. 10), 3 największe straty. Kandydaci: retake, otwarcia CT/T, trade, runda po pierwszym fragu, pistolety, force. Strzałka trendu od 5 pkt.
Uwaga: „po plancie” vs rywale to matematyczne odbicie retake, więc nie może być drugim punktem; pokazujemy samo %.
## Braki w danych
Nazwa rywala nie jest zapisana (tylko gdy skład pasuje do zapisanego rywala; inaczej sama mapa i data). Save w retake wymaga `RoundTicks`. Terminu treningu ani meczu nie ma.
Playlista rund z wielu meczów już działa (`lib/replay/playlist.ts`).
## Zakres
A: średni (`stats.ts` + test, `load.ts`: kills i ticki, `page.tsx` od nowa, 2–3 komponenty, i18n; bez schematu). B: duży (dodatkowo radar i grupowanie miejsc; pokrywa się z „Analizą mapy”).
