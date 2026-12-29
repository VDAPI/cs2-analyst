"use client";

import { useEffect, useMemo } from "react";
import { useReplayScreen } from "@/app/(dashboard)/replay/[matchId]/replay-context";
import { pageFont } from "@/lib/canvas/page-font";
import { CANVAS_COLORS, alpha } from "@/lib/canvas/palette";
import { makeCanvasToWorld } from "@/lib/canvas/radar";
import { STAGE_SIZE } from "@/lib/canvas/scene";
import type { LiveCursor } from "@/lib/replay/live";
import { useNotesApi } from "../notes/notes-store";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import type { LiveController } from "./controller";
import { trackPointer, type PointerTracker } from "./track-pointer";

/** CSS pixels. */
const DOT = 7;
const TAG_H = 20;
const TAG_PAD = 7;
const TEXT = 12;

/** The leader's pointer on the viewer's map; their name is with it only when it appears. */
export function LeaderCursor({ controller, name }: { controller: LiveController; name: string }) {
  const stage = useStage();
  const { layer, stop } = useMemo(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let due = 0;
    let width = 0;
    let font = "";
    const wake = () => {
      timer = null;
      stage.invalidate();
    };
    /** Draws again after `ms`; an earlier plan stays. */
    const wakeIn = (ms: number) => {
      const at = performance.now() + ms;
      if (timer && due <= at) return;
      if (timer) clearTimeout(timer);
      due = at;
      timer = setTimeout(wake, ms);
    };
    const drawing: StageLayer = {
      draw: ({ ctx, project, ui }) => {
        const c = controller.leaderCursor();
        if (!c) return;
        const p = project(c.x, c.y, c.z);
        if (!font) {
          font = `600 ${TEXT}px ${pageFont("sans")}`;
          ctx.font = font;
          width = Math.min(160, Math.ceil(ctx.measureText(name).width)) + 2 * TAG_PAD;
        }
        // By the edge of the map the name goes to the other side.
        const m = ctx.getTransform();
        const px = m.a * ui;
        const x = m.a * p.x + m.e;
        const y = m.d * p.y + m.f;
        const left = x + (DOT + 6 + width) * px > ctx.canvas.width;
        const above = y + (DOT + 4 + TAG_H) * px > ctx.canvas.height;

        ctx.translate(p.x, p.y);
        ctx.scale(ui, ui);
        ctx.globalAlpha = c.alpha;
        ctx.beginPath();
        ctx.arc(0, 0, DOT + 6, 0, Math.PI * 2);
        ctx.fillStyle = alpha(CANVAS_COLORS.accent, 0.3);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, DOT, 0, Math.PI * 2);
        ctx.fillStyle = CANVAS_COLORS.accent;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = CANVAS_COLORS.textPrimary;
        ctx.stroke();

        if (c.still === 0) stage.invalidate();
        else wakeIn(c.still);
        if (c.name === 0) return;

        ctx.globalAlpha = c.alpha * c.name;
        const tx = left ? -(DOT + 4) - width : DOT + 4;
        const ty = above ? -(DOT + 2) - TAG_H : DOT + 2;
        ctx.beginPath();
        ctx.roundRect(tx, ty, width, TAG_H, 6);
        ctx.fillStyle = CANVAS_COLORS.accent;
        ctx.fill();
        ctx.font = font;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = CANVAS_COLORS.canvas;
        ctx.fillText(name, tx + TAG_PAD, ty + TAG_H / 2 + 0.5, width - 2 * TAG_PAD);
      },
    };
    return { layer: drawing, stop: () => void (timer && clearTimeout(timer)) };
  }, [controller, name, stage]);
  useStageLayer("live-cursor", layer);
  useEffect(() => stop, [stop]);
  return null;
}

/** World limits of the message. */
const FAR = 20_000;
/** Ring around a held finger, which covers the spot itself. */
const RING = 34;
/** A lifted finger leaves its mark this long: a short press is meant to be noticed. */
const LINGER_MS = 1_000;

/**
 * Sends where the leader points: the mouse over the map, or a finger held
 * still for a moment and then moved. The ring says the finger points now.
 */
export function OwnPointer({ controller }: { controller: LiveController }) {
  const stage = useStage();
  const notes = useNotesApi();
  const { mapConfig } = useReplayScreen();
  const { layer, stop } = useMemo(() => {
    const toWorld = makeCanvasToWorld(mapConfig, STAGE_SIZE);
    const lowerBelow = mapConfig?.lower?.posX != null ? mapConfig.lower.below : null;
    let tracker: (PointerTracker & { canvas: HTMLCanvasElement }) | null = null;
    /** Canvas pixels → stage units, as last drawn. */
    let m: DOMMatrix | null = null;
    let finger: LiveCursor | null = null;
    /** What the team sees now. */
    let told: LiveCursor | null = null;
    let lingering: ReturnType<typeof setTimeout> | null = null;
    const off = () => {
      if (lingering) clearTimeout(lingering);
      lingering = null;
      if (told) controller.setCursor({ ...told, off: true });
      told = null;
    };

    const worldAt = (px: number, py: number): LiveCursor | null => {
      if (!m) return null;
      const w = toWorld((px - m.e) / m.a, (py - m.f) / m.d);
      const x = Math.round(w.x);
      const y = Math.round(w.y);
      if (Math.abs(x) > FAR || Math.abs(y) > FAR) return null;
      return lowerBelow == null ? { x, y } : { x, y, z: lowerBelow + (w.level === "lower" ? -1 : 1) };
    };
    const detach = () => {
      tracker?.stop();
      tracker = null;
    };
    const drawing: StageLayer = {
      draw: ({ ctx, project, ui }) => {
        m = ctx.getTransform();
        if (tracker?.canvas !== ctx.canvas) {
          detach();
          tracker = {
            canvas: ctx.canvas,
            ...trackPointer(ctx.canvas, {
              busy: () => notes.getState().drawing,
              move: (px, py, held) => {
                const at = worldAt(px, py);
                if (at) {
                  if (lingering) clearTimeout(lingering);
                  lingering = null;
                  told = at;
                  controller.setCursor(at);
                }
                if (!held) return;
                finger = at;
                stage.invalidate();
              },
              release: () => {
                finger = null;
                lingering = setTimeout(off, LINGER_MS);
                stage.invalidate();
              },
              leave: off,
            }),
          };
        }
        if (!finger) return;
        const p = project(finger.x, finger.y, finger.z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, RING * ui, 0, Math.PI * 2);
        ctx.lineWidth = 3 * ui;
        ctx.strokeStyle = CANVAS_COLORS.accent;
        ctx.stroke();
        ctx.fillStyle = alpha(CANVAS_COLORS.accent, 0.2);
        ctx.fill();
      },
    };
    return {
      layer: drawing,
      stop: () => {
        detach();
        off();
      },
    };
  }, [controller, mapConfig, notes, stage]);
  useStageLayer("live-pointer", layer);
  useEffect(() => stop, [stop]);
  return null;
}
