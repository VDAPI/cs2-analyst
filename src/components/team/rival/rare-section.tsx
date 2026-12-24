import { ChevronDown } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** A section that is shut until asked for (players, demos, notes); looks like a shut `Panel`. */
export function RareSection({ title, summary, first = false, children }: { title: string; summary: React.ReactNode; /** Right under something that already ends with a line. */ first?: boolean; children: React.ReactNode }) {
  return (
    <LazyDetails
      className={cn("group/rare border-[var(--border)]", !first && "border-t")}
      // Keyed: on a long page this element arrives in a chunk of its own and React takes it for a list item.
      summary={
        <summary key="head" className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 font-display text-sm font-semibold uppercase tracking-[0.08em] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 lg:min-h-11 [&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 -rotate-90 text-[var(--text-secondary)] transition-transform duration-150 group-open/rare:rotate-0" />
          <h2 className="shrink-0 font-[inherit]">{title}</h2>
          <span className="ml-auto min-w-0 truncate font-mono text-sm normal-case tracking-normal tabular-nums text-[var(--text-secondary)] group-open/rare:hidden">{summary}</span>
        </summary>
      }
    >
      <div className="border-t border-[var(--border)]">{children}</div>
    </LazyDetails>
  );
}
