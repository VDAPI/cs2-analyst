"use client";

import { useEffect, useMemo } from "react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { MAX_DRAWING_POINTS, MAX_SHAPES, countPoints, noteShapes } from "@/lib/replay/notes";
import { farEnough, finishShape, noteAlpha, type Pt } from "@/lib/replay/sketch";
import { useReplayPlayer } from "@/stores/replay-player";
import { useStage, useStageLayer, type Project, type StageLayer } from "../stage/stage-context";
import { drawNoteShapes } from "./draw-shapes";
import { useNotes, useNotesApi } from "./notes-store";

/** Drawings step back behind the opened one, or while a new one is made. */
const OTHERS_ALPHA = 0.3;
/** A held-down scribble stops growing here; it is simplified on release anyway. */
const MAX_RAW = 4000;

/** World units per stage unit, read off the projection so no map numbers are needed here. */
function worldPerStage(project: Project): number {
  const a = project(0, 0);
  const b = project(1000, 0);
  return 1000 / Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y));
}

/** Draws the notes and the sketch on the map; while the tools are out, a drag draws. */
export function useNotesLayer() {
  const store = useNotesApi();
  const stage = useStage();
  const toast = useToast();
  const t = useT();
  const drawing = useNotes((s) => s.drawing);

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
      draw: ({ ctx, tick, project, ui }) => {
        perStage = worldPerStage(project);
        const player = useReplayPlayer.getState();
        const round = player.round?.number;
        const { notes, activeId, sketch, drawing: now } = store.getState();
        const here = notes.filter((n) => n.roundNumber === round && noteAlpha(n.tick, tick) > 0);
        const opened = here.some((n) => n.id === activeId);
        for (const n of here) {
          const alpha = noteAlpha(n.tick, tick) * (now || (opened && n.id !== activeId) ? OTHERS_ALPHA : 1);
          drawNoteShapes(ctx, noteShapes(n), project, ui, alpha);
        }
        if (!sketch || sketch.round !== round) return;
        if (now) {
          drawNoteShapes(ctx, sketch.shapes, project, ui);
          const live = stroke.length ? shapeOf(ui) : null;
          if (live) drawNoteShapes(ctx, [live], project, ui);
        } else if (!player.playing) {
          drawNoteShapes(ctx, sketch.shapes, project, ui, noteAlpha(sketch.tick, tick));
        }
      },
      pointer: drawing
        ? {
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
          }
        : null,
    };
  }, [store, stage, toast, t, drawing]);

  useStageLayer("notes", layer);
  useEffect(() => store.subscribe(stage.invalidate), [store, stage]);
}
