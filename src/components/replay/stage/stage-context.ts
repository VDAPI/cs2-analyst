"use client";

/**
 * What the map stage gives its tools (drawing, live session, clip preview):
 * coordinates and a layer to draw on. The stage owns the canvas, the camera
 * and the animation loop; a tool registers a `StageLayer` and never touches
 * the canvas itself.
 */
import type { Circle } from "@/lib/canvas/spread";
import { createContext, useContext, useEffect } from "react";

/** World → stage units (1024 across the radar image). `z` picks the level on two-level maps. */
export type Project = (x: number, y: number, z?: number) => { x: number; y: number };

/** Visible part of the map, in stage units. */
export interface StageView {
  /** Centre. */
  cx: number;
  cy: number;
  /** 1 = the whole map fits. */
  zoom: number;
}

export interface LayerFrame {
  /** Transformed to stage units: draw at `project(x, y, z)`. */
  ctx: CanvasRenderingContext2D;
  tick: number;
  project: Project;
  /** Stage units per CSS pixel: multiply sizes given in screen pixels by it. */
  ui: number;
}

export interface StagePoint {
  /** World coordinates (one decimal). */
  x: number;
  y: number;
  /** A height on the touched level; only on two-level maps. */
  z?: number;
  /** Stage units per CSS pixel at this moment. */
  ui: number;
}

export interface StageLayer {
  /** While registered, the mistake's marks stay off the map (the film being cut doesn't have them). */
  hidesMistake?: boolean;
  draw?: (frame: LayerFrame) => void;
  /** Under the players and their labels, over the floor and the smokes. */
  under?: boolean;
  /** Spots of the drawing, in stage units, that the players' labels keep off. */
  covers?: (project: Project, ui: number) => Circle[];
  /**
   * While set, one-finger / left-button drags go to the tool instead of
   * panning (two fingers still pan and zoom). `null` from `down` lets the
   * stage handle the gesture.
   */
  pointer?: {
    down: (p: StagePoint) => boolean;
    move: (p: StagePoint) => void;
    up: (p: StagePoint) => void;
    cancel: () => void;
  } | null;
}

export interface Stage {
  /** Returns the unregister function. Later layers draw on top. */
  addLayer: (id: string, layer: StageLayer) => () => void;
  getView: () => StageView;
  /** `follow`: ease there instead of jumping. */
  setView: (view: StageView, opts?: { follow?: boolean }) => void;
  /** Called when the user (not `setView`) moves the camera. */
  onViewChange: (cb: (view: StageView) => void) => () => void;
  /** Keeps this many CSS pixels at the bottom of the stage free of the map, for a tool's strip. */
  reserveBottom: (px: number) => void;
  /** Redraw once while paused. */
  invalidate: () => void;
}

export const StageContext = createContext<Stage | null>(null);

export function useStage(): Stage {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("useStage outside <ReplayStage>");
  return stage;
}

/** Registers `layer` for the component's lifetime; pass a memoised object. */
export function useStageLayer(id: string, layer: StageLayer | null) {
  const stage = useStage();
  useEffect(() => {
    if (!layer) return;
    const remove = stage.addLayer(id, layer);
    stage.invalidate();
    return () => {
      remove();
      stage.invalidate();
    };
  }, [stage, id, layer]);
}
