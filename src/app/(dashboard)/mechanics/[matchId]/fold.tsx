import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** A closed section with its name and, when it helps to decide, how much is inside. Rendered on first open. */
export function Fold({ label, count, className, children }: { label: string; count?: number; className?: string; children: ReactNode }) {
  return (
    <LazyDetails
      className={cn("group/fold", className)}
      summary={
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium text-[var(--accent-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] md:px-5 [&::-webkit-details-marker]:hidden">
          {label}
          {count != null && <span className="font-mono text-[13px] text-[var(--text-tertiary)]">{count}</span>}
          <ChevronDown className="h-4 w-4 text-[var(--text-tertiary)] transition-transform group-open/fold:rotate-180" aria-hidden />
        </summary>
      }
    >
      {children}
    </LazyDetails>
  );
}
