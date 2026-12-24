import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** The rest of a list behind one quiet line; `preview` says what is in it, so it is never an empty bar. */
export function MoreRows({ label, count, preview, className, children }: { label: string; count?: number; preview?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <LazyDetails
      className={cn("group/more border-t border-[var(--border)]", className)}
      summary={
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="shrink-0">{label}</span>
          {count != null && <span className="font-mono text-[var(--text-tertiary)]">{count}</span>}
          {preview && <span className="min-w-0 truncate text-[13px] text-[var(--text-tertiary)] group-open/more:invisible">{preview}</span>}
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform duration-150 group-open/more:rotate-180" aria-hidden />
        </summary>
      }
    >
      {children}
    </LazyDetails>
  );
}
