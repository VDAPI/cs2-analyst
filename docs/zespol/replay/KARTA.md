# Dział: Replay 2D (`replay`)

Wątek (kierownik): „Dział Replay 2D: oglądanie dem” · start 2026-12-15 · stan: audyt (faza 0, rozpoczęty)

## Cel (1–3 zdania)
Drużyna ogląda razem demo 2D płynnie jak w grze, zatrzymuje na momencie, rysuje i zostawia notatki, wysyła link do momentu i robi klip. To główny powód, dla którego drużyna płaci za plan Team.

## Stan obecny (audyt, bez zmian w kodzie) — szkic z 2026-12-15, do dokończenia
Rozmiar kodu działu (linie): `replay-viewer.tsx` 882 (za duży, jeden plik robi wszystko), `replay-draw.ts` 734,
`finding-clip.tsx` 438, `playback-controls.tsx` 412, `clip-render.ts` 319, `moment-tools.tsx` 272,
`replay-store.ts` 246, `board-draw.ts` 241, `highlights.ts` 184, `export.ts` 157, `kino-layout.tsx` 152.
Razem ok. 4,7 tys. linii.
Do sprawdzenia w audycie (każdy punkt = zrzut + liczba):
- płynność: FPS przy 1×/4×, czas do pierwszej klatki, przeskok między rundami (lag naprawiany w PR z 2026-10-25),
- kontrolki: ile przycisków na wierzchu, co schować pod (i), mobile 360 px,
- wygląd: czytelność graczy/granatów/śmierci na radarze, poziomy map (Nuke/Vertigo/Train),
- oś rundy: znaczniki zabójstw, bomby, błędów z raportu,
- rysowanie i notatki (`MapNote`), linki do momentu (`?round=&tick=`), wspólne oglądanie drużyną (dziś brak synchronizacji na żywo),
- klipy i eksport MP4/GIF, highlighty (`/clips`).

## Rzeczy (specjaliści, każdy jedna rzecz)
| Id | Rola (agent) | Pliki (tylko te rusza) | Wersja | Ostatnia ocena | Stan |
|---|---|---|---|---|---|
| `replay.odtwarzacz` | specjalista | `replay/[matchId]/{replay-viewer,playback-controls}.tsx`, `src/stores/replay-store.ts` | – | – | audyt |
| `replay.wyglad` | specjalista | `src/lib/canvas/{replay-draw,palette,radar}.ts` | – | – | audyt |
| `replay.os` | specjalista | `playback-controls.tsx` (oś), znaczniki | – | – | audyt |
| `replay.rysowanie` | specjalista | `moment-tools.tsx`, `src/lib/canvas/board-draw.ts` | – | – | audyt |
| `replay.wspolne` | specjalista | `kino-layout.tsx`, `playlist-bar.tsx`, linki momentu | – | – | audyt |
| `replay.klipy` | specjalista | `src/lib/clips/{clip,export,load}.ts`, `clip-render.ts`, `finding-clip*.tsx` | – | – | audyt |
| `replay.highlighty` | specjalista | `src/lib/clips/highlights.ts`, `src/app/(dashboard)/clips/` | – | – | audyt |
Krytyk: agent `krytyk`, rubryka `docs/ZESPOL.md` §5, średnia ≥ 4/5 przed stroną ocen.

## Następny krok (gdy właściciel wznowi)
1. Zrzuty replay (desktop + 360 px) z lokalnej aplikacji, pomiar FPS → uzupełnić „Stan obecny”.
2. Każda rzecz: karta audytu z obrazkiem i wariantami A/B/C → krytyk → strona ocen (`STRONA.md`).
3. Kod dopiero po akceptacji właściciela.
