import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/** Dot with a cross: the player died here. Red only when a mistake led to it. */
export function DeathMark({ label, neutral, className }: { label: string; neutral?: boolean; className?: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full", neutral ? "bg-[var(--surface-4)] text-[var(--text-primary)]" : "bg-[var(--mistake)] text-[var(--on-accent)]", className)}
    >
      <X className="h-3 w-3" strokeWidth={3} aria-hidden />
    </span>
  );
}

/** Marks a nickname inside a fact, so its digits aren't styled as a number (`Nums`). */
export const isolate = (name: string) => `\u2068${name}\u2069`;

/** Copy with its numbers set in the mono face. */
export function Nums({ children }: { children: string }) {
  return children.split(/(\u2068[^\u2069]*\u2069|\d[\d.,]*(?:\s?(?:s|ms|HP|\$)(?![\p{L}]))?)/u).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : part.startsWith("\u2068") ? (
      <span key={i}>{part.slice(1, -1)}</span>
    ) : (
      <span key={i} className="font-mono text-[0.95em] text-[var(--text-primary)] [word-spacing:-0.3em]">
        {part}
      </span>
    )
  );
}
