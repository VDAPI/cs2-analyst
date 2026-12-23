# WPISY konto.mecze v1 (pliki wspólne i innych działów)

`/queue` i `/library` przekierowują na `/matches`, więc nic poniżej nie jest zepsute; chodzi o usunięcie starych nazw i zbędnego skoku.

## Nawigacja
- `src/components/layout/nav-items.ts:64-65`: usuń pozycje `/queue` i `/library` oraz importy ikon `ListOrdered`, `Library`; klucze `nav.queue`, `nav.library` z `pl.ts` / `en.ts`.
- `scripts/test-platform.ts:194`: usuń `/queue` i `/library` z listy ekranów.

## Linki
| Plik | Dziś | Ma być |
|---|---|---|
| `src/components/notifications/notification-bell.tsx:213` | `/queue` | `/matches` (tekst `notifications.seeQueue`: „Zobacz mecze”) |
| `src/lib/notifications/text.ts:48, 56` | `/library`, `/queue` | `/matches` (testy: `test-platform.ts:173, 176`, `test-integrations.ts:242`) |
| `src/app/manifest.ts:25` | skrót „Kolejka analiz” `/queue` | „Mecze / Matches” `/matches` |
| `src/app/(dashboard)/settings/settings-content.tsx:618, 621` | `/library` i `/queue` | jeden link `/matches` |
| `src/app/(dashboard)/premier/premier-client.tsx:371` | `/queue` | `/matches` |
| `src/components/faceit-history-picker.tsx:116` | `router.push("/queue")` | `router.push("/matches")` |

`src/middleware.ts:54-55` zostaje (stare adresy dalej wymagają logowania).

## Teksty w pl.ts / en.ts
- Usuń nieużywane `upload.queue`, `upload.library`.
- `upload.duplicate`: „Znajdziesz je w Bibliotece” → „Znajdziesz je w Meczach”.
- `onboarding.start.step2Body`: „widzisz w kolejce” → „widzisz w Meczach”.

## prisma/schema.prisma (zalecane)
- `Kill`: `@@index([roundId])`. Dziś go nie ma, więc odczyt killi meczu i kasowanie analizy skanują całą tabelę.

## CLAUDE.md (dopisek do S7)
- `/matches` to jedyna lista meczów: `getMatchList()` (jedna strona, sumy i mapy liczy baza) i `getQueueItems()` (tylko niezakończone) w `src/lib/library.ts`, widok w `src/components/match-list/`. `/queue` i `/library` tylko przekierowują.

## e2e
- Zrzuty wzorcowe: `mecze` do odświeżenia, `kolejka` i `biblioteka` do usunięcia.
