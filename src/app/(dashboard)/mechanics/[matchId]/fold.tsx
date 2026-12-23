import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** A closed section with its name and, when it helps to decide, how much is inside or its result. Rendered on first open. */
export function Fold({ label, count, summary, className, children }: { label: string; count?: number; summary?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <LazyDetails
      className={cn("group/fold", className)}
      summary={
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 font-display text-sm font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] md:px-5 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-[var(--text-secondary)] transition-transform group-open/fold:rotate-0" aria-hidden />
          <span className="shrink-0">{label}</span>
          {count != null && <span className="font-mono text-[13px] text-[var(--text-tertiary)]">{count}</span>}
          {summary && <span className="ml-auto min-w-0 truncate font-mono text-[13px] font-semibold normal-case tracking-normal text-[var(--text-primary)] group-open/fold:hidden">{summary}</span>}
        </summary>
      }
    >
      {children}
    </LazyDetails>
  );
}
