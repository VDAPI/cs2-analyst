"use client";

import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useReducedMotion } from "@/components/clips/use-clip-playback";
import { SituationPreview, type SituationPreviewProps } from "@/components/match/situation-preview";
import { cn } from "@/lib/utils/cn";

export interface HeroClipProps extends Omit<SituationPreviewProps, "playing" | "className"> {
  href: string;
  /** What happens in it. */
  label: string;
  /** Round clock; empty when it isn't known. */
  caption: string;
  /** "kosztowne", "bez kosztu", or "inna sytuacja" when it isn't about the number beside it. */
  note: string | null;
  costly: boolean;
}

/** The moment beside the leading number: a 2D frame that plays while pointed at and opens the clip in the report. */
export function HeroClip({ href, label, caption, note, costly, ...preview }: HeroClipProps) {
  const [pointed, setPointed] = useState(false);
  const still = useReducedMotion();
  return (
    <Link
      href={href}
      aria-label={note ? `${label}, ${note}` : label}
      onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setPointed(true)}
      onBlur={() => setPointed(false)}
      className="group relative flex min-h-[220px] flex-col focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
    >
      <SituationPreview {...preview} playing={pointed && !still} className="pointer-events-none min-h-0 grow" />
      <span className="flex h-12 shrink-0 items-center gap-2.5 bg-[var(--surface-2)] pl-2 pr-3 text-sm text-[var(--text-secondary)] sm:pr-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-4)] text-[var(--text-primary)] transition-colors duration-150 group-hover:bg-[var(--accent)] group-hover:text-[var(--on-accent)] group-focus-visible:bg-[var(--accent)] group-focus-visible:text-[var(--on-accent)]">
          <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
        </span>
        <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)]">
          R{preview.round} {caption}
        </span>
        <span className="min-w-0 truncate">{label}</span>
        {note && <span className={cn("ml-auto shrink-0 text-[13px]", costly ? "text-[var(--mistake)]" : "text-[var(--text-tertiary)]")}>{note}</span>}
      </span>
    </Link>
  );
}
