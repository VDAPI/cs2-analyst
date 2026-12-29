---
name: replay-canvas
description: Canvas rendering patterns for the 2D replay viewer and heatmap visualizations. Covers coordinate transforms, player rendering, heatmap KDE, and playback architecture. Use when building or modifying any canvas-based feature.
---

# Canvas Rendering — Replay, Heatmaps, Grenades

## Shared building blocks (S5) — reuse, don't copy

| What | Where |
| --- | --- |
| Canvas colors mirroring the tokens (`CANVAS_COLORS`, `GRENADE_STYLE`, `healthColor`) | `src/lib/canvas/palette.ts` |
| `makeWorldToCanvas`, `drawRadarBackground`, `drawEmptyHint`, `TOOL_CANVAS_SIZE`, `RadarConfig` | `src/lib/canvas/radar.ts` |
| Heatmap KDE layer + legend gradient | `src/lib/canvas/heatmap-layer.ts` |
| 2D replay scene: tokens, view cones, smokes, grenade paths, bomb, deaths, mistake marker, labels that avoid each other. One drawing for the replay, the finding clips and the exported files | `createScene()` in `src/lib/canvas/scene.ts` (parts in `scene-*.ts`, `labels.ts`, `spread.ts`, `floor-mask.ts`) |
| Clip cameras and the export overlay | `src/lib/canvas/clip-render.ts` |
| `MapViewport` (heatmaps, grenades; **not** the replay): square canvas with pinch / Ctrl+wheel zoom, drag pan, double-tap reset, +/− buttons, `onTap` in canvas coords, overlays as children | `src/components/maps/map-viewport.tsx` |
| `useRadarImage(src)`, `useCanvasUiScale(canvasRef, zoom)` | `src/components/maps/use-canvas.ts` |
| `FindingClip`: a few seconds of 2D replay around one finding (zoomed camera, view cones, marker), loaded on demand via `fetchRoundData` (`src/lib/replay/fetch-round.ts`) | `src/components/replay/finding-clip.tsx` |
| One heatmap screen for a match or a whole map (`source.kind`) | `src/components/maps/heatmap-explorer.tsx` |
| `ToolHeader` (PageHeader + score), `Segmented`, `ControlGroup`, `ToggleRow`, `ToolSelect`, `ToolMatchGrid` / `ToolEmptyState` pickers | `src/components/tools/` |

Rules:
- Canvas 2D and SVG attributes can't read CSS vars: use `CANVAS_COLORS` / `GRENADE_STYLE.line`; DOM uses `var(--token)` (`GRENADE_STYLE.token`).
- Markers and labels are multiplied by `ui = useCanvasUiScale(canvasRef, zoom)` so they keep a readable on-screen size on phones and don't balloon when zoomed. Game-world sizes (smoke radius) are not scaled.
- Tap targets on the canvas: pick the nearest object within `radius * ui` from `MapViewport`'s `onTap`.
- At 1× the viewport keeps `touch-action: pan-y` so the page still scrolls over the map; zoomed it is `none`.
- No full-map flash under `prefers-reduced-motion`; heatmaps are never animated.

## Replay viewer (`/replay/[matchId]`)

One full-window screen: `AppShell` renders `/replay/<id>` without its menus. The files sit next to `page.tsx` (`replay-viewer.tsx` = providers and grid, `top-bar`, `round-strip`, `roster`, `kill-list`, `mistake-list`, `bottom-bar`, `transport`…). `StageProvider` (`StageContext`) wraps `LiveProvider` and `NotesProvider`, and those wrap the whole screen.

### Three clocks, never mixed
- `playhead()` from `src/stores/replay-player.ts`: the exact position in ticks. Only canvas code reads it.
- `useReplayPlayer((s) => s.tick)`: the same position for React, at most 10 times a second. Subscribe to a derived value (`aliveAt`, an index), not to the raw tick, wherever possible.
- `clockAt(round, tick)` (`src/lib/replay/clock.ts`): the only way to print round time (1:55 down, 0:40 after the plant). Never compute it from ticks by hand; the tick rate is `TICK_RATE`.

A round starts at the end of freeze time (`round.freezeEnd`) and stops on its last tick; play then starts it again.

### Stage (`src/components/replay/stage/`)
- `StageController` (no React) owns the canvas, the camera and the only `requestAnimationFrame` loop: `advance(ms)` → `scene.draw` → layers. Paused, it draws only after a change; a hidden tab pauses playback.
- The canvas has the size of its box in **device pixels** and is never scaled with CSS. Everything is drawn in stage units (`STAGE_SIZE` = 1024 across the radar); multiply sizes meant in screen pixels by `ui`.
- `camera.ts` is pure (zoom at the cursor, pan limits, bounds of the visible part of the radar); test: `npx tsx scripts/test-replay-stage.ts`.
- Drawing something of your own: register a layer, never touch the canvas.

```tsx
const layer = useMemo<StageLayer>(() => ({
  draw: ({ ctx, tick, project, ui }) => { const p = project(x, y, z); ctx.arc(p.x, p.y, 6 * ui, 0, Math.PI * 2); ctx.stroke(); },
  under: true, // below the players and their labels; leave out to draw on top
  pointer: active ? { down, move, up, cancel } : null, // takes one-finger drags while set
}), [active]);
useStageLayer("my-tool", layer); // state changed outside React: useStage().invalidate()
```

### Data
- `fetchRoundData` → `/api/matches/[matchId]/ticks`, every 8th tick (`REPLAY_INTERVAL`); positions between frames are interpolated (`src/lib/replay/frames.ts`). Types: `src/lib/replay/types.ts`.
- `RoundData.sites` (letters A/B) comes from the ticks route, so clips and shared pages have them too.
- What happened in the round (kills with times, alive counts, mistakes grouped into moments, how it ended): `src/lib/replay/round-state.ts`. The list and the timeline both read it.
- Who is "us": `getReplayViewer()` (`src/lib/replay/viewer-context.ts`) → `useReplayScreen()`. Sides are per round; the match score is never colored CT/T.

### Screen rules
- Keys (`use-replay-keys.ts`): Space, ←/→ 5 s, Shift+←/→ round, ↑/↓ previous / next event, F full screen, D pencil, Esc. They are ignored in form fields.
- Deep link: `?round=&tick=&player=&finding=` starts 2 s before the tick (`LEAD_S`); `pl` / `pi` = round playlist; `view` is ignored.
- Side panels and phone lists fold; the state is in localStorage `cs2a:replay-folded` (`use-panels.ts`). Below 1024 px: map, tabs, and the bottom bar that is always visible.
- The bottom bar sets `--toast-bottom` and `--bottom-nav-height`, so toasts stand above the controls.
- A phone on its side (`useSideways`, `use-panels.ts`) has the lists, the draw tools and the clip panel in the column next to the map.
- Every player has one number: roster, map, timeline and kill list show the same one.

### Notes and sketches (`src/components/replay/notes/`)
- `focus.ts` (`notesFocus`) is the only place that decides which note stands out (map, sentence, list, live session).
- Nothing unsaved gets lost: `unsaved()` in `notes-store.ts` = new sketches and changed notes; they wait on the list, outlined on the timeline, and in localStorage (`unsaved.ts`). The map and the clip draw `newSketches()` only, a changed note stays as saved.
- New words are at most `MAX_NEW_TEXT` letters. Changing a note's content clears who has seen it; saving without a change sends nothing.
- A layer's `covers()` returns the spots that labels keep off (drawings, the sentence, the kill feed).
- Copy lives in `src/lib/i18n/messages/replay/*.{pl,en}.ts` (`replay2d.<area>.…`).

## Coordinate transform

```typescript
const worldToCanvas = makeWorldToCanvas(mapConfig); // memoize per mapConfig
// x = (gameX - posX) / scale * (1024 / width);  y = (posY - gameY) / scale * (1024 / height)
```
Y is inverted (posY - gameY). Map configs: `src/lib/utils/maps.ts`. Unknown maps fall back to Mirage's numbers.

## Heatmap rendering (Gaussian KDE)
1. White radial gradients per point (radius 35) on an offscreen canvas
2. Alpha → intensity `min(alpha / 180, 1)`
3. Colorize with `HEATMAP_STOPS`: transparent → violet 0.25 → lime 0.45 → warning 0.6 → mistake 0.8
4. Draw with `blur(6px)`; radar grayscale at 50%
5. Dots: kills mistake, deaths `deathGray`, headshot ring lime (`--headshot-gold`)

## Grenades (`/grenades/[matchId]`)
- Side filter uses the thrower's side **in that round** (`sideInRound` / `createSideResolver` in `src/lib/utils/sideSplit.ts`, per-round from stored winners + scores), not `MatchPlayer.team`.
- Tap a landing spot or a list row to select; the selected grenade links to the replay at its tick.
