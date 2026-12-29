# Wpisy: ekonomia v3

`CLAUDE.md`, punkt „Player profile, compare, match economy”, po `lossBonusAt`:

> What the screen says is `src/lib/match/economy-story.ts` (pure): `gearVerdict` (one sentence; "gear decided" only past a Fisher test, under 10 rounds just the result; it counts won rounds, like the bars) and `economyBreaks` (at most three: a weak buy although an eco paid for a full buy next round, a weak buy with cash for a full one, a full buy lost to an eco or half buy, one player's habit). Each needs proof in the recorded money and a lost follow-up round. A break marks only the round of the mistake; the streak after it is `lostAfter`, a result, never another mistake. With fewer than three breaks `bestSteal` adds the round won on the cheapest gear against a full buy. Which team is "us" comes from `loadViewerSide`, other lineups are named by `lineupName`.

## Prośby do działu UI
- `Panel` nie umie być domyślnie zwinięty: ciasteczko `cs2a-panels` trzyma tylko zwinięte. „Zakupy graczy” i „Wszystkie liczby” zapisują więc w nim odwrotny wpis (`ekonomia.gracze.otwarte` = otwarte przez widza) we własnym `Section`. Z `defaultShut` w `Panel` ten kod znika.
- `--warning` i `--t-gold` są prawie takie same. Ekonomia oznacza błąd trójkątem, więc kształt wystarcza, ale tokeny warto rozsunąć.
