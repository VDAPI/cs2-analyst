"use client";

import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { SituationPreview, type SituationPreviewProps } from "@/components/match/situation-preview";

/** The moment behind the leading number: a 2D frame that plays while pointed at and opens the clip in the report. */
export function HeroClip({ href, label, caption, ...preview }: Omit<SituationPreviewProps, "playing" | "className"> & { href: string; label: string; caption: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <Link
      href={href}
      aria-label={label}
      onPointerEnter={(e) => e.pointerType === "mouse" && setPlaying(true)}
      onPointerLeave={() => setPlaying(false)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setPlaying(true)}
      onBlur={() => setPlaying(false)}
      className="group relative flex min-h-[220px] flex-col focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
    >
      <SituationPreview {...preview} playing={playing} className="pointer-events-none min-h-0 grow" />
      <span className="flex h-12 shrink-0 items-center gap-2.5 bg-[var(--surface-2)] pl-2 pr-3 text-sm text-[var(--text-secondary)]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-4)] text-[var(--text-primary)] transition-colors duration-150 group-hover:bg-[var(--accent)] group-hover:text-[var(--on-accent)] group-focus-visible:bg-[var(--accent)] group-focus-visible:text-[var(--on-accent)]">
          <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
        </span>
        <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)]">
          R{preview.round} {caption}
        </span>
        <span className="min-w-0 truncate">{label}</span>
      </span>
    </Link>
  );
}
