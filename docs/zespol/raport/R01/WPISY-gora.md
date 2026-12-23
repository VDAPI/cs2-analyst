# WPISY: raport.gora v1

## src/lib/i18n/messages/pl.ts, `onboarding.tour`
```ts
player: { title: "Wybierz gracza", body: "Każdy z 10 graczy ma swój raport. Liczba przy nicku to jego kosztowne sytuacje." },
summary: { title: "Podsumowanie meczu", body: "Tyle razy błąd skończył się śmiercią albo trafieniem. Błędy z tych samych kilku sekund to jedna sytuacja." },
top: { title: "Najpierw trzy rzeczy", body: "Trzy przyczyny, które wracają najczęściej. Zacznij od pierwszej, reszta poczeka." },
advice: { title: "Jedna rada", body: "Każda przyczyna ma jedną radę i jedną liczbę z tego meczu." },
clip: { title: "Podgląd 2D", body: "Kliknij kadr, żeby obejrzeć sytuację od pierwszego błędu do śmierci. Strzałkami przejdziesz do następnej." },
"vs-pro": { title: "Ty vs pro", body: "Obok twojej liczby jest mediana pro. Znak ≈ to szacunek. Cała tabela jest w zakładce Ty vs pro." },
all: { title: "Reszta w zakładkach", body: "Rola, trener AI, porównanie z pro, mocne strony i wszystkie błędy z klipami." },
actions: { title: "Replay i udostępnianie", body: "Replay pokazuje całą rundę ze znacznikami błędów. Raport udostępnisz linkiem bez logowania." },
```
Tytuły `player` i `summary` sprawdzają testy E2E, zostają bez zmian.

## src/lib/i18n/messages/en.ts, `onboarding.tour`
```ts
player: { title: "Pick a player", body: "Each of the 10 players has their own report. The number next to the name is their costly situations." },
summary: { title: "Match summary", body: "How many times a mistake ended in a death or a hit. Mistakes within the same few seconds count as one situation." },
top: { title: "Three things first", body: "The three causes that keep coming back. Start with the first one, the rest can wait." },
advice: { title: "One piece of advice", body: "Every cause has one piece of advice and one number from this match." },
clip: { title: "2D preview", body: "Click the frame to watch the situation from the first mistake to the death. Arrow keys take you to the next one." },
"vs-pro": { title: "You vs pro", body: "The pro median sits next to your number. ≈ marks an estimate. The full table is in the You vs pro tab." },
all: { title: "The rest is in the tabs", body: "Role, AI coach, comparison with pros, strengths and every mistake with its clip." },
actions: { title: "Replay and sharing", body: "The replay shows the whole round with mistake markers. A link shares the report, no login needed." },
```

## Klucze do usunięcia (PL i EN)
Nieużywane po tej zmianie: `onboarding.demo.description`, `onboarding.demo.noData`, `winprob.summaryCost`, `winprob.wpa`, `winprob.foot` (przed usunięciem sprawdzić, czy nikt ich nie dodał u siebie).

## CLAUDE.md
W „Findings and the report (S10)” zamienić ostatnie zdanie o raporcie na:
> Report `/report/[matchId]`: `loadReport()` + `ReportBody` (also `/demo` and `/s/<token>`, read-only). Tabs are links (`?tab=role|coach|pro|good|all`, `LinkTabs`); only the open tab's data is read. The first tab is `SituationBoard` (`src/components/match/situation-*`): costly situations, three insight cards, clip window opened by `?s=<situation key>` (`situationHref`). The one number per cause is chosen in `CAUSE_METRIC` (`situation-metric.ts`), short facts in `findingFact` (`situation-view.ts`), clip length in `situationClip` (≤ 12 s, ends after the death).

W „Win probability” usunąć wzmiankę o sumie kosztów w raporcie (jeśli jest): zostaje tylko koszt na karcie błędu.

## Dział ML
- `FindingView.proReady`: dopisać warunek w jednym miejscu, `canAskPro` w `src/app/(dashboard)/report/[matchId]/finding-card.tsx`.
- `loadReportWinProb` i `totalCostPp` w `src/lib/winprob/report.ts` nie mają już wywołań.

## Dział Replay (FindingClip)
- Prop do przewijania z zewnątrz (`seekTick`) i `onTick`: klik na osi czasu montuje dziś klip od nowa, a kropki nie idą za odtwarzaniem.
- Kolor znaczników na pasku: błędy limonkowe, a stałe znaczenie błędu to `--mistake` (np. prop `marksTone="mistake"`).

## src/components/share/share-button.tsx
Wariant samej ikony (`iconOnly`): nagłówek raportu chowa podpis stylami z zewnątrz.

## E2E
Zrzuty wzorcowe do wygenerowania: `raport`, `przyklad` (1280 i 360).
