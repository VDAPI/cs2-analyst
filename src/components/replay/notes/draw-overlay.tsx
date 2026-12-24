"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils/cn";
import { playersAt } from "@/lib/replay/frames";
import type { ReplayNote } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { useStageLayer, type StageLayer } from "../stage/stage-context";
import { useNotes } from "./notes-store";
import { useCurrentNote } from "./notes-provider";
import { quietSide, type Side } from "./quiet-side";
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
  center: "left-1/2 -translate-x-1/2",
  left: "left-1.5",
  right: "right-1.5",
};

/** Lies over the map's bottom edge, so the map is as big in a round with notes as in any other. */
function Caption() {
  const note = useCurrentNote();
  const listOpen = useNotes((s) => s.listOpen);
  const viewerId = useNotes((s) => s.viewerId);
  // A teammate's sentence isn't in the film being cut.
  const cutting = useClipStore((s) => s.range !== null);
  if (!note?.text || listOpen || (cutting && note.author.id !== viewerId)) return null;
  return <CaptionText key={note.id} note={note} />;
}

/** In the middle, or in the corner where it hides fewer players of the note's moment. */
function CaptionText({ note }: { note: ReplayNote }) {
  const box = useRef<HTMLParagraphElement>(null);
  const [side, setSide] = useState<Side | null>(null);

  const layer = useMemo<StageLayer>(() => {
    let a = 0;
    let e = 0;
    let f = 0;
    return {
      draw: ({ ctx, project, ui }) => {
        const m = ctx.getTransform();
        const el = box.current;
        // Only when the camera or the map's size changed.
        if (!el || (m.a === a && m.e === e && m.f === f)) return;
        ({ a, e, f } = m);
        const px = 1 / (m.a * ui);
        const players = playersAt(useReplayPlayer.getState().round?.frames ?? [], note.tick)
          .filter((p) => p.isAlive)
          .map((p) => {
            const at = project(p.x, p.y, p.z);
            return { x: (m.a * at.x + m.e) * px, y: (m.d * at.y + m.f) * px };
          });
        const next = quietSide(players, ctx.canvas.width * px, { y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
        // Never a React update in the middle of a frame.
        queueMicrotask(() => setSide(next));
      },
    };
  }, [note]);
  useStageLayer("caption", layer);

  return (
    <p
      ref={box}
      className={cn(
        // Above the live session's strip when there is one.
        "absolute bottom-1.5 line-clamp-2 w-max max-w-[min(94%,560px)] rounded-md bg-[var(--glass-bg)] px-2 py-0.5 text-[13px] leading-5 text-[var(--text-primary)] lg:px-3 lg:py-1 lg:text-[15px] [[data-live-strip=all]~div_&]:bottom-16 lg:[[data-live-strip=wide]~div_&]:bottom-16",
        side ? "animate-fade-in" : "invisible",
        PLACE[side ?? "center"]
      )}
    >
      {note.text}
    </p>
  );
}
