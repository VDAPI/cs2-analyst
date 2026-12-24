"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useReplayScreen } from "@/app/(dashboard)/replay/[matchId]/replay-context";
import type { Circle } from "@/lib/canvas/spread";
import { cn } from "@/lib/utils/cn";
import { playersAt } from "@/lib/replay/frames";
import type { ReplayNote } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import { useNotes } from "./notes-store";
import { useCurrentNote } from "./notes-provider";
import { boxCovers, quietSide, type Side, type Top } from "./quiet-side";
import { useNotesLayer } from "./use-notes-layer";
import { loadDrawTools } from "./use-pencil";

const DrawTools = dynamic(() => loadDrawTools().then((m) => m.DrawTools), { ssr: false });

/** Over the map: the notes themselves, the tools while drawing, and the sentence when the list is out of sight. */
export function DrawOverlay() {
  const frame = useRef<HTMLDivElement>(null);
  const drawing = useNotes((s) => s.drawing);
  useNotesLayer();
  return (
    <div ref={frame} className={cn("pointer-events-none absolute inset-0", drawing && "shadow-[inset_0_0_0_2px_var(--border-active)]")}>
      {drawing ? <DrawTools frame={frame} /> : <Caption />}
    </div>
  );
}

const PLACE: Record<Side, string> = {
  center: "items-end justify-center",
  left: "items-end justify-start",
  right: "items-end justify-end",
  top: "items-start justify-center",
  "top-left": "items-start justify-start",
  "top-right": "items-start justify-end",
};

/** Lies over the map's edge, so the map is as big in a round with notes as in any other. */
function Caption() {
  const note = useCurrentNote();
  const listOpen = useNotes((s) => s.listOpen);
  if (!note?.text || listOpen) return null;
  return <CaptionText key={note.id} note={note} />;
}

/** Room for the zoom buttons in the map's top right corner. */
const BUTTONS = 56;

/** In the middle of the bottom, or where it hides fewer players of the note's moment. */
function CaptionText({ note }: { note: ReplayNote }) {
  const { playlist } = useReplayScreen();
  const stage = useStage();
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLParagraphElement>(null);
  const [side, setSide] = useState<Side | null>(null);

  const layer = useMemo<StageLayer>(() => {
    let a = 0;
    let e = 0;
    let f = 0;
    let covers: Circle[] = [];
    return {
      covers: () => covers,
      draw: ({ ctx, project, ui }) => {
        const m = ctx.getTransform();
        const map = frame.current;
        const el = box.current;
        // Only when the camera or the map's size changed.
        if (!map || !el || (m.a === a && m.e === e && m.f === f)) return;
        ({ a, e, f } = m);
        /** Stage units → CSS pixels of the part the sentence may take. */
        const css = (x: number, y: number) => ({ x: (x + e / a) / ui - map.offsetLeft, y: (y + f / a) / ui - map.offsetTop });
        const players = playersAt(useReplayPlayer.getState().round?.frames ?? [], note.tick)
          .filter((p) => p.isAlive)
          .map((p) => {
            const at = project(p.x, p.y, p.z);
            return css(at.x, at.y);
          });
        const area = { w: map.clientWidth, h: map.clientHeight };
        const size = { w: el.offsetWidth, h: el.offsetHeight };
        // On touch there is one button, and only once the map is zoomed.
        const clear = stage.getView().zoom <= 1.01 && window.matchMedia("(pointer: coarse)").matches;
        const tops: Top[] = playlist ? [] : (["top", "top-left"] as Top[]).filter((t) => clear || (area.w - size.w) / (t === "top" ? 2 : 1) > BUTTONS);
        if (clear && !playlist) tops.push("top-right");
        const next = quietSide(players, area, size, tops);
        covers = boxCovers(next, area, size).map((c) => ({ x: (c.x + map.offsetLeft) * ui - e / a, y: (c.y + map.offsetTop) * ui - f / a, r: c.r * ui }));
        // Never a React update, nor another frame, in the middle of a frame.
        queueMicrotask(() => {
          setSide(next);
          stage.invalidate();
        });
      },
    };
  }, [note, playlist, stage]);
  useStageLayer("caption", layer);

  return (
    <div
      ref={frame}
      className={cn(
        // Above the live session's strip when there is one.
        "absolute inset-1.5 flex [[data-live-strip=all]~div_&]:bottom-16 lg:[[data-live-strip=wide]~div_&]:bottom-16",
        PLACE[side ?? "center"]
      )}
    >
      <p
        ref={box}
        className={cn(
          "line-clamp-3 max-w-[min(98%,560px)] rounded-md bg-[var(--glass-bg)] px-2 py-0.5 text-[13px] leading-5 text-[var(--text-primary)] [overflow-wrap:anywhere] lg:px-3 lg:py-1 lg:text-[15px]",
          side ? "animate-fade-in" : "invisible"
        )}
      >
        {note.text}
      </p>
    </div>
  );
}
