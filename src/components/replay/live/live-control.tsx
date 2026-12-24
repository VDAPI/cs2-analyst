"use client";

import dynamic from "next/dynamic";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { canLead } from "@/lib/live/rules";
import { cn } from "@/lib/utils/cn";
import { useAskTwice } from "../notes/use-ask-twice";
import type { LiveController } from "./controller";
import { LeaderPlace } from "./leader-place";
import { LiveDot } from "./live-dot";
import { useLive } from "./live-provider";

const LivePeople = dynamic(() => import("./live-people").then((m) => m.LivePeople), { ssr: false });

/**
 * Phones: the session gets its own row over the map. Without one there is only
 * "start" in the menu; for somebody watching along everything is in the strip
 * at the bottom, so no row either.
 */
export function useLiveRow(): "row" | null {
  const live = useLive();
  if (!live?.view.session) return null;
  return live.view.role === "following" ? null : "row";
}

/** Top bar: start (owner, coach) / join / the session's people. */
export function LiveControl() {
  const t = useT();
  const live = useLive();
  if (!live) return null;
  const { view, controller, viewer } = live;

  if (!view.session) {
    if (!canLead(viewer.team?.role)) return null;
    return (
      <Button
        variant="secondary"
        className="h-10 shrink-0 bg-[var(--surface-2)] px-3.5 max-lg:h-11 max-lg:w-11 max-lg:px-0"
        disabled={view.busy}
        title={t("replay2d.live.start")}
        onClick={() => void controller.lead()}
      >
        <Radio className="h-[18px] w-[18px] text-[var(--accent-2)]" aria-hidden />
        <span className="max-lg:sr-only">{t("replay2d.live.start")}</span>
      </Button>
    );
  }

  if (view.role === "none") {
    return (
      <div className="flex shrink-0 items-center gap-3 rounded-lg border border-[var(--border-active)] bg-[var(--surface-3)] py-0 pl-3.5 text-sm">
        <LiveDot />
        <span className="max-w-40 truncate">{t("replay2d.live.leads", { name: view.session.leader.name })}</span>
        <Button variant="cta" className="h-10" onClick={() => controller.follow()}>
          {t("replay2d.live.join")}
        </Button>
      </div>
    );
  }

  return (
    <div className="group/live flex shrink-0 items-center gap-2 max-lg:relative max-lg:max-w-full max-lg:shrink">
      {view.role === "leading" && (
        <span className="flex h-8 items-center gap-2.5 whitespace-nowrap rounded-full bg-[var(--accent-muted)] pl-3.5 pr-3 text-[13px] font-semibold text-[var(--accent-hover)] max-lg:bg-[var(--surface-3)] max-sm:group-has-[[data-sure]]/live:hidden">
          <LiveDot />
          {t("replay2d.live.title")}
        </span>
      )}
      {view.role === "following" && (
        <span className="flex h-10 items-center gap-3 rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] pl-3.5 text-sm max-lg:hidden">
          <LiveDot />
          <span className="max-w-40 truncate">{t("replay2d.live.leads", { name: view.session.leader.name })}</span>
          <Button variant="secondary" className="-my-px -mr-px h-10 px-3.5" onClick={() => controller.alone()}>
            {t("replay2d.live.watchAlone")}
          </Button>
        </span>
      )}
      {view.role === "solo" && (
        // In the same place, so one press goes there and back.
        <span className="flex h-10 min-w-0 items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-3.5 text-sm max-lg:h-11">
          <LeaderPlace controller={controller} name={view.session.leader.name} />
          <Button variant="cta" className="-my-px -mr-px h-10 px-4 max-lg:h-11" title={t("replay2d.live.backTo")} aria-label={t("replay2d.live.backTo")} onClick={() => controller.follow()}>
            {t("replay2d.live.back")}
          </Button>
        </span>
      )}
      <LivePeople key={view.role === "leading" ? "lead" : "watch"} />
      {view.role === "leading" && (
        <EndButton controller={controller} watched={view.members.length > 0} />
      )}
    </div>
  );
}

/** Ends the session for everybody, so with somebody watching it asks once more in place. */
function EndButton({ controller, watched }: { controller: LiveController; watched: boolean }) {
  const t = useT();
  const { asking, press } = useAskTwice(() => void controller.end());
  const sure = asking && watched;
  return (
    <Button
      variant="secondary"
      className={cn("h-10 min-w-[6.5rem] bg-[var(--surface-2)] px-3.5", sure && "border-[var(--mistake)] bg-[var(--mistake-muted)] text-[var(--mistake)] hover:bg-[var(--mistake-muted)] hover:text-[var(--mistake)]")}
      // On a phone the question takes the place of "live".
      data-sure={sure || undefined}
      onClick={watched ? press : () => void controller.end()}
    >
      {t(sure ? "replay2d.live.endSure" : "replay2d.live.end")}
    </Button>
  );
}
