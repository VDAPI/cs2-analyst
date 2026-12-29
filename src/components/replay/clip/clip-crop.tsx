"use client";

import { useMemo } from "react";
import type { ClipFilm } from "@/components/clips/clip-film";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import { STAGE_SIZE } from "@/lib/canvas/scene";
import { noteAlpha } from "@/lib/replay/sketch";
import { useReplayPlayer } from "@/stores/replay-player";
import { drawNoteShapes } from "../notes/draw-shapes";
import { newSketches, useNotesApi } from "../notes/notes-store";
import { useStageLayer, type StageLayer } from "../stage/stage-context";

const LINE = 2;
const OUTSIDE_ALPHA = 0.5;

/** On the big map: what the film's camera sees, the rest dimmed; and the unsaved sketches while the loop plays. */
export function useClipCrop(film: ClipFilm | null, follows: boolean) {
  const notes = useNotesApi();
  const layer = useMemo<StageLayer | null>(
    () =>
      film && {
        hidesMistake: true,
        draw: ({ ctx, tick, project, ui }) => {
          const state = notes.getState();
          const { playing, round } = useReplayPlayer.getState();
          // While paused the notes' own layer draws them.
          if (playing && !state.drawing) {
            for (const s of newSketches(state)) if (s.round === round?.number) drawNoteShapes(ctx, s.shapes, project, ui, noteAlpha(s.tick, tick));
          }
          if (!follows) return;
          const { cx, cy, zoom } = film.camera(tick);
          const side = STAGE_SIZE / zoom;
          const far = STAGE_SIZE * 4;
          ctx.beginPath();
          ctx.rect(-far, -far, far * 3, far * 3);
          ctx.rect(cx - side / 2, cy - side / 2, side, side);
          ctx.globalAlpha = OUTSIDE_ALPHA;
          ctx.fillStyle = CANVAS_COLORS.canvas;
          ctx.fill("evenodd");
          ctx.globalAlpha = 1;
          ctx.lineWidth = LINE * ui;
          ctx.strokeStyle = CANVAS_COLORS.accent2;
          ctx.strokeRect(cx - side / 2, cy - side / 2, side, side);
        },
      },
    [film, follows, notes]
  );
  useStageLayer("clip", layer);
}
