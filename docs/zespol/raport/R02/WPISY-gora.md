# Wpisy do plików wspólnych: `raport.gora` v2

## `src/lib/i18n/messages/pl.ts` i `en.ts` (`onboarding.tour`)
Raport nie pokazuje już szacunków „≈”, a zakładka „Ty vs pro” nazywa się „Porównanie”.
- pl `clip`: `{ title: "Klip 2D", body: "Gra sam w pętli. Kliknij, żeby otworzyć pełny klip. Strzałkami przejdziesz do następnej sytuacji." }`
- pl `vs-pro`: `{ title: "Ty i pro", body: "Obok twojej liczby stoi wartość zmierzona na meczach pro." }`
- en `clip`: `{ title: "2D clip", body: "It loops by itself. Click it to open the full clip. The arrows take you to the next situation." }`
- en `vs-pro`: `{ title: "You and pros", body: "Next to your number: the value measured on pro matches." }`

## `CLAUDE.md`, akapit „Findings and the report (S10)”
Zamiast „The first tab is `SituationBoard` … deaths.”:
> The first tab is `SituationBoard` (`src/components/match/situation-*`): the whole match as one line of rounds (`RoundLine`, pure `src/lib/findings/round-line.ts`: kills, death, costly, the clip a round opens), up to three causes beside one clip that loops by itself (`SituationStage`; the only one that loads), and the clip window opened by `?s=<situation key>` (`situationHref`) with the list it steps through. The line, the list and the clip share one pick. One or two causes leave room for the player's best round; with nothing costly the list holds facts (`calmTracks`: best round, main killer, first deaths). Pro values with `source: "reference"` are never shown.

Nazwy broni na ekranie zawsze przez `weaponLabel` (`src/lib/utils/weapons.ts`): zna też granaty, Zeusa i C4. `WEAPON_LABEL` to tylko broń palna (replay po niej poznaje strzały).

## Dla działu Analiza / Trener (nie ruszone)
`src/components/roles/role-card.tsx` (zakładka „Rola”) dalej pokazuje „≈” z `reference.ts` w kolumnie PRO.
