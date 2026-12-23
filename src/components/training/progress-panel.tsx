"use client";

import { ChevronDown } from "lucide-react";
import { usePanel } from "@/components/studio";
import { cn } from "@/lib/utils/cn";

/**
 * A studio `Panel` that starts shut. The panels cookie only remembers what
 * someone shut, so this one stores the opposite: its id in the cookie means it
 * was opened. Goes away once `Panel` can start shut by itself.
 */
export function ShutPanel({
  id,
  title,
  summary,
  actions,
  children,
}: {
  id: string;
  title: string;
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { open: untouched, toggle } = usePanel(`${id}-opened`);
  const open = !untouched;
  const bodyId = `panel-${id.replaceAll(".", "-")}`;
  return (
    <section aria-label={title} className="min-w-0 border-b border-[var(--border)]">
      <header className={cn("flex min-h-12 flex-wrap items-center gap-x-3 px-3 sm:px-5 lg:min-h-11", open && "border-b border-[var(--border)]")}>
        <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em]">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={bodyId}
            className="group/tog -ml-1.5 flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md px-1.5 uppercase tracking-[inherit] text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
          >
            <ChevronDown
              aria-hidden
              className={cn("h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 group-hover/tog:text-[var(--text-primary)]", !open && "-rotate-90")}
            />
            {title}
          </button>
        </h2>
        {open ? actions : <div className="ml-auto flex min-w-0 items-center gap-3 font-mono text-sm font-semibold tabular-nums">{summary}</div>}
      </header>
      <div id={bodyId} hidden={!open} className="min-w-0">
        {open ? children : null}
      </div>
    </section>
  );
}
