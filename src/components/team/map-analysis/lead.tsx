"use client";

import type { LeadFact } from "@/lib/team/map-view";
import { unbroken } from "./unbroken";
import { cn } from "@/lib/utils/cn";

/** What the view says before anyone reads the list: at most three numbers; one that comes from an entry opens it. */
export function Lead({ facts, color, onPick, className }: { facts: LeadFact[]; color: string; onPick?: (id: string) => void; className?: string }) {
  // A single fact has the whole line.
  if (facts.length === 1 && !facts[0].item)
    return (
      <p className={cn("flex flex-wrap items-baseline gap-x-2.5 border-b border-[var(--border)] px-3 py-2 text-[13px] leading-5 text-[var(--text-primary)] sm:px-5", className)}>
        <b className="font-mono text-xl font-semibold leading-6 tabular-nums" style={{ color }}>
          {facts[0].value}
        </b>
        {facts[0].text}
        {facts[0].sub && <span className="text-[var(--text-secondary)]">{facts[0].sub}</span>}
      </p>
    );
  return (
    <ul className={cn("flex border-b border-[var(--border)]", className)}>
      {facts.map((f) => {
        const { item } = f;
        const body = (
          <>
            <b className="block font-mono text-xl font-semibold leading-6 tabular-nums" style={{ color }}>
              {f.value}
            </b>
            <span className="block break-words text-[13px] leading-4 text-[var(--text-primary)]">{f.text}</span>
            {f.sub && <span className="block break-words text-xs leading-4 text-[var(--text-secondary)]">{unbroken(f.sub)}</span>}
          </>
        );
        return (
          <li key={f.value + f.text} className="group min-w-0 flex-1 basis-0 border-l border-[var(--border)] first:border-l-0">
            {item && onPick ? (
              <button type="button" onClick={() => onPick(item)} className="flex h-full w-full flex-col items-start px-3 py-2.5 text-left hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:group-first:pl-5">
                {body}
              </button>
            ) : (
              <div className="px-3 py-2.5 sm:group-first:pl-5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
