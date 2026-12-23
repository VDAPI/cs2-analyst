"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";

export interface ReplayTarget {
  matchId: string;
  round: number;
  tick?: number;
  /** SteamID of the player to follow. */
  player?: string;
  finding?: string;
}

/** The replay's deep link: the same round and moment the viewer is looking at. */
export function replayHref({ matchId, round, tick, player, finding }: ReplayTarget): string {
  const query = new URLSearchParams({ round: String(round) });
  if (tick !== undefined) query.set("tick", String(tick));
  if (player) query.set("player", player);
  if (finding) query.set("finding", finding);
  return `/replay/${encodeURIComponent(matchId)}?${query}`;
}

/**
 * The one way from a still preview to the real 2D replay. Always violet with
 * the play icon, always says the round and time it opens at.
 */
export function ReplayLink({
  target,
  time,
  size = "md",
  className,
}: {
  target: ReplayTarget;
  /** Round clock of the moment, "0:43". */
  time?: string;
  /** `icon` is for shut panels; `block` spans the width above a preview on phones. */
  size?: "md" | "icon" | "block";
  className?: string;
}) {
  const t = useT();
  const moment = time ? `R${target.round} ${time}` : `R${target.round}`;
  return (
    <Link
      href={replayHref(target)}
      aria-label={t("studio.openReplay", { moment })}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] font-display font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none",
        size === "md" && "h-8 px-3 text-sm pointer-coarse:h-11",
        size === "icon" && "h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11",
        size === "block" && "h-12 w-full text-base",
        className
      )}
    >
      <Play aria-hidden className="h-3.5 w-3.5 fill-current" />
      {size !== "icon" && t("studio.replay")}
      {size === "block" && <span className="font-mono text-[15px]">{moment}</span>}
    </Link>
  );
}
