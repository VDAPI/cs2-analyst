# druzyna.mecz: audyt (R01)

Dziś: `/matches/[matchId]/team`, 9 sekcji samego tekstu, 0 map. 6042 px na 1280, 10809 px na telefonie, 22 punktory na górze.

## Słabości (sprawdzone w kodzie)
1. Nie odpowiada na „dlaczego przegraliśmy”: karta rundy ma tylko „przegrana”, nigdzie nie ma listy przegranych ani powodu (`team/page.tsx:158-181`).
2. Rundy powtórzone: pistolety (`:228`), force/eco (`:239`), potem wszystkie od nowa (`:365`). Karta skopiowana lokalnie, a `components/team-analysis/round-card.tsx` nie jest nigdzie importowany (martwy plik).
3. Domyślnie otwiera się RYWAL, a bez podpiętego Steama zawsze skład „CT” (`:72-73`); skład zespołu (roster) nie jest brany pod uwagę.
4. Wybór składu to 5 nicków z `truncate` w jednej linii (`:126`): na 360 px ucięte, składy nie do odróżnienia. Zamiennik: przełącznik z nazwą drużyny.
5. Rady są pisane przeciw rywalowi („Zablokujcie to utility”, `pl.ts:1302-1317`), a pokazują się też, gdy oglądasz własną drużynę (`page.tsx:207`).
## Błędy (potwierdzone uruchomieniem `src/bug.ts` na funkcjach z repo)
- **Zły czas plantu.** `hitS` = pierwsze wejście, nie plant (`antistrat.ts:698`), a tekst pokazuje je jako plant (`breakdown-text.ts:214`). Plant w 60 s (0:55) → ekran pisze „bomba podłożona na 1:41”. Skutek uboczny: granaty rzucone między wejściem a plantem dostają zegar C4 (`breakdown-text.ts:237`).
- **Fałszywe „Rush A”.** „Wejście” = 2 graczy w promieniu 1100 u od plantu (`antistrat.ts:41,43,696`); na Mirage to też wyjście z rampy (ok. 850 u). Dwóch stojących tam od 14 s, trzech na Top Mid, bez plantu → „Rush A, na bombie na 1:41”. Psuje nazwy zagrywek, tempo i „powtarzane zagrywki” (także u rywala).
- Drobne: „save po plancie” przy każdej przegranej, w której ktoś przeżył (`antistrat.ts:842`), także po nieudanym retake'u. Teksty PL na sztywno (`page.tsx:216`, `round-browser.tsx`).
## Wyciąć / schować
Akapit „Najważniejsze”, potrójne karty rund, tabele default/ustawienia/granaty/gracze → ekran analizy mapy (CT · T · Utility); CSV, druk, folder, nazwy pozycji → menu „⋯”.
## Czego brakuje w danych (demo już to ma, `RoundBreakdown` nie oddaje)
- `plantS` i powód końca rundy; śmierci rundy (kto, gdzie, kiedy, wymiana); x,y rzutu granatu (`from` to tylko nazwa, `antistrat.ts:617`); trasy jako punkty x,y (dziś same nazwy); pozycja rywala-zabójcy.
- Powód przegranej liczony regułą, bez ML: pistolet+2 → pierwsza śmierć bez wymiany → oddane 5v4 → przegrany retake/post-plant → eco/force. Jedna runda = jeden powód.
- Nazwa rywala: znana tylko, gdy jest zapisany jako rywal; inaczej „Drużyna <nick>”.
## Zmiany w plikach: duże
`team/page.tsx` (od nowa, ok. 390 → 150 linii), `antistrat.ts` (nowe pola, poprawka wejścia, `ANTISTRAT_VERSION`), `breakdown-text.ts` (średnie), nowe: pasek rund, radar rundy, `loss-reason.ts` + test. „Przegrane po kolei” używa gotowego `playlistHref`.
