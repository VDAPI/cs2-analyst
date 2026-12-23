"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, ListVideo } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { iconButton } from "./styles";

export interface ReplayPlaylist {
  index: number;
  total: number;
  prevHref: string | null;
  nextHref: string | null;
}

/** "3/12 ‹ ›" over the map: steps through the rounds picked in the team analysis. */
export function PlaylistBar({ playlist, className }: { playlist: ReplayPlaylist; className?: string }) {
  const t = useT();
  const step = (href: string | null, label: string, icon: React.ReactNode) =>
    href ? (
      <Link href={href} aria-label={label} title={label} className={iconButton}>
        {icon}
      </Link>
    ) : (
      <span aria-hidden className={cn(iconButton, "opacity-30")}>
        {icon}
      </span>
    );
  return (
    <nav
      aria-label={t("replay2d.player.playlist")}
      className={cn("flex items-center rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] pl-2.5", className)}
    >
      <ListVideo className="h-4 w-4 text-[var(--accent-hover)]" aria-hidden />
      <span className="ml-2 font-mono text-sm tabular-nums">
        {playlist.index + 1}/{playlist.total}
      </span>
      {step(playlist.prevHref, t("replay2d.player.playlistPrev"), <ChevronLeft className="h-5 w-5" aria-hidden />)}
      {step(playlist.nextHref, t("replay2d.player.playlistNext"), <ChevronRight className="h-5 w-5" aria-hidden />)}
    </nav>
  );
}
