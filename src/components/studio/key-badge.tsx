import { cn } from "@/lib/utils/cn";
import type { InsightTone } from "@/lib/studio/rounds";
import { toneStyle } from "./tones";

/** Numbered square that ties an insight to its rounds and its preview. */
export function KeyBadge({ nr, tone, dim, className }: { nr: number; tone: InsightTone; dim?: boolean; className?: string }) {
  return (
    <span
      style={toneStyle(tone)}
      className={cn(
        "grid h-5 w-5 shrink-0 place-items-center rounded font-mono text-[13px] font-bold leading-none tabular-nums",
        dim
          ? "bg-[color-mix(in_srgb,var(--c)_20%,var(--surface-1))] text-[var(--c)]"
          : "bg-[var(--c)] text-[var(--on-accent)]",
        className
      )}
    >
      {nr}
    </span>
  );
}
