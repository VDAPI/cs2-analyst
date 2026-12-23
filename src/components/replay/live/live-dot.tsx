import { cn } from "@/lib/utils/cn";

/** The "live" light. */
export function LiveDot({ off }: { off?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("h-2 w-2 shrink-0 rounded-full", off ? "bg-[var(--warning)]" : "bg-[var(--accent)] shadow-[0_0_0_4px_var(--accent-glow)]")}
    />
  );
}
