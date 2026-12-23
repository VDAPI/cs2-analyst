"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { drawNoteShapes } from "../notes/draw-shapes";
import { useNotes } from "../notes/notes-store";
import { useStageLayer, type StageLayer } from "../stage/stage-context";
import type { LiveController, LiveView } from "./controller";
import { LiveDot } from "./live-dot";
import { useLive } from "./live-provider";
import { NotesBridge } from "./notes-bridge";

/** Strip over the map: who leads, "oglądam sam" / "wróć do prowadzącego". */
export function LiveBanner() {
  const live = useLive();
  if (!live) return null;
  const joined = live.view.role !== "none";
  return (
    <>
      <NotesBridge controller={live.controller} />
      {joined && <LeaderDrawing controller={live.controller} />}
      {joined && <Strip view={live.view} controller={live.controller} />}
    </>
  );
}

function Strip({ view, controller }: { view: LiveView; controller: LiveController }) {
  const t = useT();
  const drawing = useNotes((s) => s.drawing);
  const { role, session } = view;
  const name = session?.leader.name ?? "";
  const trouble =
    view.link === "lost" ? t("replay2d.live.reconnecting")
    : view.down ? t("replay2d.live.down")
    : role !== "leading" && !view.leaderOnline ? t("replay2d.live.leaderAway", { name })
    : null;
  if (role === "leading" && !trouble) return null;

  return (
    <div
      role="status"
      // Over the map: the note's sentence makes room for it.
      data-live-strip={trouble || role === "solo" ? "" : undefined}
      className={cn(
        "absolute left-1/2 z-10 flex min-h-12 w-max max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-3 rounded-xl border bg-[var(--surface-2)] p-1 pl-4 text-sm shadow-[var(--shadow-md)]",
        // The drawing tools lie at the bottom.
        drawing ? "top-2" : "bottom-2",
        role === "solo" ? "border-[var(--border-hover)]" : "border-[var(--border-active)]",
        // On a wide screen the top bar says it.
        role === "following" && !trouble && "lg:hidden",
        // On a phone it takes the place of the controls (they are the leader's
        // now) and leaves the clock and the map alone.
        role === "following" && !drawing &&
          "max-lg:fixed max-lg:bottom-0 max-lg:left-[5.25rem] max-lg:right-0 max-lg:z-30 max-lg:min-h-[calc(3.75rem+env(safe-area-inset-bottom))] max-lg:w-auto max-lg:max-w-none max-lg:translate-x-0 max-lg:justify-between max-lg:rounded-none max-lg:border-0 max-lg:bg-[var(--surface-1)] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:pr-2 max-lg:shadow-none"
      )}
    >
      {(trouble || role === "following") && <LiveDot off={trouble !== null} />}
      <span className={cn("min-w-0 truncate", role === "leading" && "pr-3")}>
        {trouble ?? (role === "solo" ? t("replay2d.live.watchingAlone") : t("replay2d.live.leads", { name }))}
      </span>
      {role === "following" && (
        <Button variant="secondary" className="shrink-0 px-3.5" onClick={() => controller.alone()}>
          {t("replay2d.live.watchAlone")}
        </Button>
      )}
      {role === "solo" && (
        <Button variant="cta" className="shrink-0 px-3.5" onClick={() => controller.follow()}>
          {t("replay2d.live.back")}
        </Button>
      )}
    </div>
  );
}

/** What the leader draws right now, on everybody's map. */
function LeaderDrawing({ controller }: { controller: LiveController }) {
  const layer = useMemo<StageLayer>(
    () => ({ under: true, draw: ({ ctx, project, ui }) => drawNoteShapes(ctx, controller.leaderShapes(), project, ui) }),
    [controller]
  );
  useStageLayer("live", layer);
  return null;
}
