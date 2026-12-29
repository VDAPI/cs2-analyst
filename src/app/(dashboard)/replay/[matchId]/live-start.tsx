"use client";

import { Radio } from "lucide-react";
import { useLive } from "@/components/replay/live/live-provider";
import { useT } from "@/lib/i18n/client";
import { canLead } from "@/lib/live/rules";
import { MenuItem } from "./menu";

/** Phone: the owner or coach starts a session from the menu, off the map. A running one has its own row. */
export function LiveStartItem({ onDone }: { onDone: () => void }) {
  const t = useT();
  const live = useLive();
  if (!live || live.view.session || !canLead(live.viewer.team?.role)) return null;
  return (
    <>
      <MenuItem
        icon={<Radio className="h-[18px] w-[18px] text-[var(--accent-2)]" aria-hidden />}
        disabled={live.view.busy}
        onClick={() => {
          void live.controller.lead();
          onDone();
        }}
      >
        {t("replay2d.live.start")}
      </MenuItem>
      <div className="my-1 h-px bg-[var(--border)]" />
    </>
  );
}
