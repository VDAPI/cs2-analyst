# Wpisy: raport.smierci v3

- `src/lib/i18n/messages/raport/{pl,en}/gora.ts`: klucze `dead.title`, `dead.places`, `dead.none`, `dead.tradedOf`, `dead.open` nie są już używane (nowe są w `smierci.ts`); do usunięcia po scaleniu z `gora`.
- `CLAUDE.md`, akapit „Findings and the report (S10)”, po zdaniu o `SituationBoard`: „Below it `DeathsPanel` (`deaths-panel.tsx`): patterns (`deathPatterns` in `src/lib/findings/deaths.ts`, only what stands out from the other opponents, places or players of the match; each is a filter), one map (`DeathMap`, takes any list of `MapDeath`) and one list.”
- Zwijany panel `raport.miejsca` zniknął: mapa jest częścią `raport.smierci`. Stary wpis w ciasteczku `cs2a-panels` nic nie psuje.
- `CLAUDE.md`, ten sam akapit, dalej: „The Porównanie tab is `SideNumbers` (`src/components/match/side-numbers.tsx`, pure `src/lib/findings/side-numbers.ts`): every number on CT and on T on one scale, each next to the other players on that side (stored `NormSample` rows); one line for the whole match when no side has enough tries. A death pattern needs a lead of two and a chance ≤ 5% (`chanceOf`).”
