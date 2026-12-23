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
      data-live-strip
      className={cn(
        "absolute left-1/2 z-10 flex min-h-12 w-max max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-3 rounded-xl border bg-[var(--surface-2)] p-1 pl-4 text-sm shadow-[var(--shadow-md)]",
        // The drawing tools lie at the bottom.
        drawing ? "top-2" : "bottom-2",
        role === "solo" ? "border-[var(--border-hover)]" : "border-[var(--border-active)]"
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
    () => ({ draw: ({ ctx, project, ui }) => drawNoteShapes(ctx, controller.leaderShapes(), project, ui) }),
    [controller]
  );
  useStageLayer("live", layer);
  return null;
}
