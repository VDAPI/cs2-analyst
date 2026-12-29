# Wpisy do plików wspólnych: `raport.gora` v3

## `src/lib/i18n/messages/pl.ts` i `en.ts` (`onboarding.tour`)
Liczba przy przyczynie jest tylko wtedy, gdy gracz odstaje od reszty meczu.
- pl `advice`: `{ title: "Jedna rada", body: "Każda przyczyna ma jedną radę. Liczba pojawia się, gdy odstajesz od reszty meczu." }`
- en `advice`: `{ title: "One piece of advice", body: "Every cause has one piece of advice. A number shows up when you fall behind the others in the match." }`

## `CLAUDE.md`, akapit „Findings and the report (S10)”
Po „The line, the list and the clip share one pick.” dopisać:
> A round or a chip changes the big clip, the clip opens its window; a round without a clip leads to the replay (violet play icon). A clip of "you die alone" points at the nearest living teammate with the running time (`situation-mate.ts`) and opens on the plainest example (`plainestAlone`). The number beside a cause stands next to the other players' median and only shows when the player is among the last of the match and at least two tries behind (`insightNumber`). A situation has one advice everywhere (the cause's); the role's advice (`raport.gora.byRole.*`) is second, in the window only.
