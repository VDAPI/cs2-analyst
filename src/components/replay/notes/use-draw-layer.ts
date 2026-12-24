"use client";

import { useMemo } from "react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { MAX_DRAWING_POINTS, MAX_SHAPES, countPoints } from "@/lib/replay/notes";
import type { Pt } from "@/lib/replay/sketch";
import { farEnough, finishShape } from "@/lib/replay/stroke";
import { useReplayPlayer } from "@/stores/replay-player";
import { useStage, useStageLayer, type Project, type StageLayer } from "../stage/stage-context";
import { drawNoteShapes, shapeCovers } from "./draw-shapes";
import { useNotesApi } from "./notes-store";

/** A held-down scribble stops growing here; it is simplified on release anyway. */
const MAX_RAW = 4000;

/** World units per stage unit, read off the projection so no map numbers are needed here. */
function worldPerStage(project: Project): number {
  const a = project(0, 0);
  const b = project(1000, 0);
  return 1000 / Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y));
}

/** While the tools are out: a drag draws, and the sketch is on the map. */
export function useDrawLayer() {
  const store = useNotesApi();
  const stage = useStage();
  const toast = useToast();
  const t = useT();

  const layer = useMemo<StageLayer>(() => {
    let stroke: Pt[] = [];
    /** The level where the stroke began. */
    let z: number | undefined;
    let perStage = 5;
    const shapeOf = (ui: number) => {
      const { tool, color, sketch } = store.getState();
      return finishShape(tool, color, stroke, perStage * ui, sketch?.shapes ?? [], z);
    };
    const drop = () => {
      stroke = [];
      store.setState({ stroke: null });
      stage.invalidate();
    };

    return {
      under: true,
      draw: ({ ctx, project, ui }) => {
        perStage = worldPerStage(project);
        const { sketch } = store.getState();
        if (sketch?.round !== useReplayPlayer.getState().round?.number || !sketch) return;
        drawNoteShapes(ctx, sketch.shapes, project, ui);
        const live = stroke.length ? shapeOf(ui) : null;
        if (live) drawNoteShapes(ctx, [live], project, ui);
      },
      covers: (project, ui) => {
        const { sketch } = store.getState();
        return sketch && sketch.round === useReplayPlayer.getState().round?.number ? shapeCovers(sketch.shapes, project, ui) : [];
      },
      pointer: {
        down: (p) => {
          stroke = [[p.x, p.y]];
          z = p.z;
          stage.invalidate();
          return true;
        },
        move: (p) => {
          const next: Pt = [p.x, p.y];
          const last = stroke[stroke.length - 1];
          // Leaving the level would jump across the picture.
          if (p.z !== z) return;
          if (!last || stroke.length >= MAX_RAW || !farEnough(last, next, perStage * p.ui)) return;
          stroke.push(next);
          store.setState({ stroke: shapeOf(p.ui) });
          stage.invalidate();
        },
        up: (p) => {
          if (stroke.length === 0) return;
          if (p.z === z) stroke.push([p.x, p.y]);
          const shape = shapeOf(p.ui);
          const { sketch, addShape } = store.getState();
          const shapes = sketch?.shapes ?? [];
          if (shape) addShape(shape);
          else if (shapes.length >= MAX_SHAPES || countPoints(shapes) >= MAX_DRAWING_POINTS - 1) {
            toast({ title: t("replay2d.draw.full"), variant: "info" });
          }
          drop();
        },
        cancel: drop,
      },
    };
  }, [store, stage, toast, t]);

  useStageLayer("draw", layer);
}
