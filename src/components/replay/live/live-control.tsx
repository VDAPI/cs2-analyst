"use client";

import dynamic from "next/dynamic";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { canLead, liveTrouble } from "@/lib/live/rules";
import { EndButton } from "./end-button";
import { LeaderPlace } from "./leader-place";
import { LiveDot } from "./live-dot";
import { useLive } from "./live-provider";

const LivePeople = dynamic(() => import("./live-people").then((m) => m.LivePeople), { ssr: false });

/**
 * Phones: the session gets its own row over the map for somebody who may join
 * or come back. Without one there is only "start" in the menu; who watches
 * along has everything in the strip at the bottom, who leads has a mark in the
 * corner of the map (live-chip.tsx).
 */
export function useLiveRow(): "row" | null {
  const live = useLive();
  if (!live?.view.session) return null;
  return live.view.role === "following" || live.view.role === "leading" ? null : "row";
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

  const { name } = view.session.leader;
  const trouble = liveTrouble({ ...view, leading: view.role === "leading" });
  const who = t(trouble === "away" ? "replay2d.live.leaderAway" : "replay2d.live.leads", { name });

  if (view.role === "none") {
    return (
      <div className="flex shrink-0 items-center gap-3 rounded-lg border border-[var(--border-active)] bg-[var(--surface-3)] py-0 pl-3.5 text-sm">
        <LiveDot off={trouble !== null} />
        <span className="max-w-40 truncate">{who}</span>
        {/* Violet, as everything of the session: the page or the clip has its own lime button. */}
        <Button variant="primary" className="h-10" onClick={() => controller.follow()}>
          {t("replay2d.live.join")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-2 max-lg:relative max-lg:max-w-full max-lg:shrink">
      {view.role === "leading" && (
        <span className="flex h-8 items-center gap-2.5 whitespace-nowrap rounded-full bg-[var(--accent-muted)] pl-3.5 pr-3 text-[13px] font-semibold text-[var(--accent-hover)]">
          <LiveDot off={trouble !== null} />
          {t("replay2d.live.title")}
        </span>
      )}
      {view.role === "following" && (
        <span className="flex h-10 items-center gap-3 rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] pl-3.5 text-sm max-lg:hidden">
          <LiveDot off={trouble !== null} />
          <span className="max-w-40 truncate">{who}</span>
          <Button variant="secondary" className="-my-px -mr-px h-10 px-3.5" onClick={() => controller.alone()}>
            {t("replay2d.live.watchAlone")}
          </Button>
        </span>
      )}
      {view.role === "solo" && (
        // In the same place, so one press goes there and back.
        <span className="flex h-10 min-w-0 items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-3.5 text-sm max-lg:h-11">
          {trouble === "away" ? (
            <>
              <LiveDot off />
              <span className="max-w-40 truncate">{who}</span>
            </>
          ) : (
            <LeaderPlace controller={controller} name={name} />
          )}
          <Button variant="primary" className="-my-px -mr-px h-10 px-4 max-lg:h-11" title={t("replay2d.live.backTo")} aria-label={t("replay2d.live.backTo")} onClick={() => controller.follow()}>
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
