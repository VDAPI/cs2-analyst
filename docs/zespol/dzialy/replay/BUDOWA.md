# Replay 2D: budowa (start 2026-12-23)

Właściciel zatwierdził polecane warianty wszystkich kart (2026-12-23). Karty z opisem i zrzutami: `R01/karty.json`, `R02/karty.json`, `karty/*.jpg`. Zasady i błędy do poprawienia: `KARTA.md`.

## Podział
| Rzecz | Wariant | Pliki (tylko te rusza) |
|---|---|---|
| odtwarzacz | A Scena | `src/app/(dashboard)/replay/[matchId]/*`, `src/components/replay/stage/*`, `src/stores/replay-player.ts`, `messages/replay/player.*` |
| wyglad | B Transmisja | `src/lib/canvas/{scene,floor-mask,labels,replay-draw,clip-render}.ts`, `finding-clip*.tsx` (podłączenie) |
| os | C Stan 5v5 | `src/lib/replay/round-state.ts`, `src/components/replay/timeline/*`, `messages/replay/timeline.*` |
| rysowanie | B Rysunek z notatką | `src/lib/replay/notes.ts`, `src/components/replay/notes/*`, `src/app/api/matches/[matchId]/notes/**`, `messages/replay/draw.*` |
| wspolne | C | `src/lib/replay/live*.ts`, `src/lib/live/*`, `src/components/replay/live/*`, `src/app/api/matches/[matchId]/live/**`, `messages/replay/live.*` |
| highlighty | A Lista i jeden odtwarzacz | `src/app/(dashboard)/clips/*`, `src/components/clips/*`, `src/lib/clips/*`, `src/app/api/shares/route.ts`, `messages/replay/moments.*` |
| klipy | C Ostatnie 10 s i uchwyty | `src/components/replay/clip/*`, `messages/replay/clips.*`; po scaleniu highlightów |

## Umowa między rzeczami
- Dane: `src/lib/replay/types.ts`. Zegar: `src/lib/replay/clock.ts` (jedyny). Klatki: `src/lib/replay/frames.ts`.
- Odtwarzanie: `src/stores/replay-player.ts`. Dokładna chwila = `playhead()`, `tick` w store odświeża się 10 razy na sekundę.
- Mapa: `src/components/replay/stage/stage-context.ts`. Narzędzia rysują przez `useStageLayer`, nigdy po canvasie same.
- Obraz: `src/lib/canvas/scene.ts` (`createScene().draw`), wspólny dla replay, klipów i plików.
- Kto ogląda: `ReplayViewer` z `src/lib/replay/viewer-context.ts`.
- Teksty: `src/lib/i18n/messages/replay/<obszar>.{pl,en}.ts`, klucze `replay2d.<obszar>.*`, te same w obu językach.
- Zaślepki komponentów mają gotowe nazwy i propsy; specjalista wypełnia swoje, odtwarzacz je tylko wstawia.
