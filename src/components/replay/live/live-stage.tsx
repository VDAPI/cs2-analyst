"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { canLead } from "@/lib/live/rules";
import type { NoteShape } from "@/lib/replay/notes";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { drawNoteShapes, shapeCovers } from "../notes/draw-shapes";
import { useNotes, useNotesApi } from "../notes/notes-store";
import { useStageLayer, type StageLayer } from "../stage/stage-context";
import { LeaderCursor, OwnPointer } from "./live-cursor";
import { LiveDot } from "./live-dot";
import { useLive } from "./live-provider";

/** Over the map of a session: who leads and where, their drawing and pointer. */
export function LiveStage() {
  const live = useLive();
  if (!live?.view.session) return null;
  const { controller, view } = live;
  return (
    <>
      <LeaderDrawing />
      {view.role === "leading" ? <OwnPointer controller={controller} /> : <LeaderCursor controller={controller} name={view.session?.leader.name ?? ""} />}
      <Strip />
    </>
  );
}

function Strip() {
  const t = useT();
  const live = useLive();
  const drawing = useNotes((s) => s.drawing);
  if (!live) return null;
  const { view, controller, viewer } = live;
  const { role, session } = view;
  const name = session?.leader.name ?? "";
  const away = role !== "leading" && !view.leaderOnline;
  const trouble =
    view.link === "lost" ? t("replay2d.live.reconnecting")
    : view.down ? t("replay2d.live.down")
    : away ? t("replay2d.live.leaderAway", { name })
    : null;
  // The top bar has the rest.
  if (role !== "following" && !trouble) return null;
  /** The leader vanished: the session waits for them, or another coach goes on with it. */
  const takeOver = away && view.link === "open" && !view.down && canLead(viewer.team?.role);

  return (
    <div
      role="status"
      // Over the map: the note's sentence makes room for it.
      data-live-strip={!trouble ? undefined : role === "following" ? "wide" : "all"}
      className={cn(
        "absolute left-1/2 z-10 flex min-h-12 w-max max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-3 rounded-xl border bg-[var(--surface-2)] p-1 pl-4 text-sm shadow-[var(--shadow-md)]",
        // The drawing tools lie at the bottom.
        drawing ? "top-2" : "bottom-2",
        role === "following" ? "border-[var(--border-active)]" : "border-[var(--border-hover)]",
        // On a wide screen the top bar says it.
        role === "following" && !trouble && "lg:hidden",
        // On a phone it takes the place of the controls (they are the leader's
        // now) and leaves the clock and the map alone.
        role === "following" && !drawing &&
          "max-lg:fixed max-lg:bottom-0 max-lg:left-[5.25rem] max-lg:right-0 max-lg:z-30 max-lg:min-h-[calc(3.5rem+env(safe-area-inset-bottom))] max-lg:w-auto max-lg:max-w-none max-lg:translate-x-0 max-lg:justify-between max-lg:rounded-none max-lg:border-0 max-lg:bg-[var(--surface-1)] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:pr-2 max-lg:shadow-none"
      )}
    >
      {(trouble || role === "following") && <LiveDot off={trouble !== null} />}
      <span className={cn("min-w-0 truncate max-lg:flex-1", !takeOver && role !== "following" && "pr-3")}>{trouble ?? t("replay2d.live.leads", { name })}</span>
      {takeOver ? (
        // On a phone in two lines: the name and "offline" fit next to it.
        <Button variant="cta" className="shrink-0 px-3.5 max-lg:w-min max-lg:whitespace-normal max-lg:py-0 max-lg:text-[13px] max-lg:leading-4" disabled={view.busy} onClick={() => void controller.lead()}>
          {t(session?.leader.userId === viewer.userId ? "replay2d.live.leadHere" : "replay2d.live.takeOver")}
        </Button>
      ) : (
        role === "following" && (
          <Button variant="secondary" className="shrink-0 px-3.5" onClick={() => controller.alone()}>
            {t("replay2d.live.watchAlone")}
          </Button>
        )
      )}
    </div>
  );
}

const NONE: NoteShape[] = [];

/** What the leader draws right now, on everybody's map. */
function LeaderDrawing() {
  const notes = useNotesApi();
  const layer = useMemo<StageLayer>(() => {
    const shapes = () => {
      const { leader } = notes.getState();
      return leader && leader.round === useReplayPlayer.getState().round?.number ? leader.shapes : NONE;
    };
    return {
      under: true,
      draw: ({ ctx, project, ui }) => drawNoteShapes(ctx, shapes(), project, ui),
      covers: (project, ui) => shapeCovers(shapes(), project, ui),
    };
  }, [notes]);
  useStageLayer("live", layer);
  return null;
}
