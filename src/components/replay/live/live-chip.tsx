"use client";

import { useMemo, useRef, useState } from "react";
import { useReplayScreen } from "@/app/(dashboard)/replay/[matchId]/replay-context";
import type { Circle } from "@/lib/canvas/spread";
import { liveTrouble } from "@/lib/live/rules";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { useClipOpen } from "../clip/clip-store";
import { useNotes } from "../notes/notes-store";
import { boxCovers, calmCorner } from "../notes/quiet-side";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import { LivePeople } from "./live-people";
import { useLive } from "./live-provider";

type Corner = "top-left" | "left" | "right";
const PLACE: Record<Corner, string> = { "top-left": "items-start", left: "items-end", right: "items-end justify-end" };

/** Where everybody walks in the round: a look twice a second. */
const LOOK_EVERY = 4;

/**
 * Phone of the leader: "live" and how many watch, in the corner of the map
 * where this round's players walk the least, so the map keeps its whole height.
 * A tap opens who watches, the link and "end". The top right is the zoom's.
 */
export function LeaderChip() {
  const live = useLive();
  const stage = useStage();
  const { playlist } = useReplayScreen();
  const drawing = useNotes((s) => s.drawing);
  const cutting = useClipOpen();
  const frame = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<Corner>("top-left");
  const trouble = live ? liveTrouble({ ...live.view, leading: true }) : null;
  /** The tools, the clip's sentence and a warning lie at the bottom, a playlist at the top. */
  const only: Corner | null = playlist ? "left" : drawing || cutting || trouble ? "top-left" : null;

  const layer = useMemo<StageLayer>(() => {
    let seen: { round: LoadedRound | null; a: number; e: number; f: number; h: number } = { round: null, a: 0, e: 0, f: 0, h: 0 };
    let now: Corner = only ?? "top-left";
    let covers: Circle[] = [];
    return {
      covers: () => covers,
      draw: ({ ctx, project, ui }) => {
        const { a, e, f } = ctx.getTransform();
        const { round } = useReplayPlayer.getState();
        const h = ctx.canvas.height;
        // Only when the round, the camera or the map's size changed.
        if (seen.round === round && seen.a === a && seen.e === e && seen.f === f && seen.h === h) return;
        const map = frame.current;
        const chip = map?.firstElementChild as HTMLElement | null | undefined;
        if (!map || !chip) return;
        seen = { round, a, e, f, h };
        const area = { w: map.clientWidth, h: map.clientHeight };
        const box = { w: chip.offsetWidth, h: chip.offsetHeight };
        // Zoomed in it stays put: the camera moves all the time.
        if (!only && stage.getView().zoom <= 1.01) {
          const spots = (round?.frames ?? [])
            .filter((_, i) => i % LOOK_EVERY === 0)
            .flatMap((fr) => fr.players)
            .filter((p) => p.isAlive)
            .map((p) => {
              const at = project(p.x, p.y, p.z);
              return { x: (at.x + e / a) / ui - map.offsetLeft, y: (at.y + f / a) / ui - map.offsetTop };
            });
          now = calmCorner(spots, area, box, [now, "top-left", "left", "right"]);
        }
        covers = boxCovers(now, area, box).map((c) => ({ x: (c.x + map.offsetLeft) * ui - e / a, y: (c.y + map.offsetTop) * ui - f / a, r: c.r * ui }));
        // Never a React update, nor another frame, in the middle of a frame.
        queueMicrotask(() => {
          setSide(now);
          stage.invalidate();
        });
      },
    };
  }, [only, stage]);
  useStageLayer("live-chip", layer);

  return (
    <div ref={frame} className={cn("pointer-events-none absolute inset-2 flex", PLACE[side])}>
      <div className="pointer-events-auto">
        <LivePeople chip={{ up: side !== "top-left", off: trouble !== null }} />
      </div>
    </div>
  );
}
