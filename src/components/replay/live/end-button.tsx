"use client";

import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useAskTwice } from "../notes/use-ask-twice";
import type { LiveController } from "./controller";

/** Ends the session for everybody, so with somebody watching it asks once more in place. */
export function EndButton({ controller, watched, className }: { controller: LiveController; watched: boolean; className?: string }) {
  const t = useT();
  const { asking, press } = useAskTwice(() => void controller.end());
  const sure = asking && watched;
  return (
    <Button
      variant="secondary"
      className={cn("h-10 min-w-[6.5rem] bg-[var(--surface-2)] px-3.5", sure && "border-[var(--mistake)] bg-[var(--mistake-muted)] text-[var(--mistake)] hover:bg-[var(--mistake-muted)] hover:text-[var(--mistake)]", className)}
      onClick={watched ? press : () => void controller.end()}
    >
      {t(sure ? "replay2d.live.endSure" : "replay2d.live.end")}
    </Button>
  );
}
