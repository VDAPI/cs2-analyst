"use client";

import { useEffect, useState } from "react";
import type { LiveController } from "./controller";

/** "kuba: R3 1:15", for somebody looking around alone. */
export function LeaderPlace({ controller, name }: { controller: LiveController; name: string }) {
  const [place, setPlace] = useState(() => controller.leaderPlace());
  useEffect(() => {
    const timer = setInterval(() => {
      const next = controller.leaderPlace();
      setPlace((was) => (was?.round === next?.round && was?.clock === next?.clock ? was : next));
    }, 250);
    return () => clearInterval(timer);
  }, [controller]);
  return (
    // Not read out at every second of playback.
    <span className="flex min-w-0" aria-live="off">
      <span className="truncate">{name}</span>
      {place && (
        <span className="shrink-0 whitespace-pre font-mono font-semibold tabular-nums">
          : R{place.round} {place.clock ?? "…"}
        </span>
      )}
    </span>
  );
}
