"use client";

import { useSearchParams } from "next/navigation";
import { PlayerPicker } from "./player-picker";

/** The player picker keeping the day on screen: days switch in the browser, so only it knows which one that is. */
export function TodayPlayer({ players, value }: React.ComponentProps<typeof PlayerPicker>) {
  const day = useSearchParams().get("day");
  return (
    <PlayerPicker
      value={value}
      players={day ? players.map((p) => ({ ...p, href: `${p.href}${p.href.includes("?") ? "&" : "?"}day=${encodeURIComponent(day)}` })) : players}
    />
  );
}
