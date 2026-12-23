"use client";

import { Radio } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { canLead } from "@/lib/live/rules";
import { LiveDot } from "./live-dot";
import { LivePeople } from "./live-people";
import { useLive } from "./live-provider";

/**
 * Phones: the session gets its own row over the map. Without one there is only
 * the start button (on the map); somebody watching along has the strip at the
 * bottom, so no row either.
 */
export function useLiveRow(): "start" | "row" | null {
  const live = useLive();
  if (!live) return null;
  const { session, role } = live.view;
  if (!session) return "start";
  // Their own session led from another device: the way to take over is in the row.
  return role === "following" && session.leader.userId !== live.viewer.userId ? null : "row";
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
    <div className="flex shrink-0 items-center gap-2">
      {view.role === "leading" && (
        <span className="flex h-8 items-center gap-2.5 whitespace-nowrap rounded-full bg-[var(--accent-muted)] pl-3.5 pr-3 text-[13px] font-semibold text-[var(--accent-hover)] max-lg:bg-[var(--surface-3)]">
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
      <LivePeople key={view.role === "leading" ? "lead" : "watch"} />
      {view.role === "leading" && (
        <Button variant="secondary" className="h-10 bg-[var(--surface-2)] px-3.5" onClick={() => void controller.end()}>
          {t("replay2d.live.end")}
        </Button>
      )}
    </div>
  );
}
