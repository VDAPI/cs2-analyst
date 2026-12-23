"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface Props {
  /** Questions and the limits table; one is open at a time, under the row. */
  items: { id: string; label: string; body: ReactNode }[];
  /** Terms and privacy links. */
  children: ReactNode;
}

export function PricingFooter({ items, children }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  return (
    <footer className="mt-5 border-t border-[var(--border)] pt-3 text-[13px] text-[var(--text-tertiary)]">
      <div className="flex flex-wrap items-center gap-x-6">
        {items.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-expanded={open === id}
            aria-controls={`pricing-${id}`}
            onClick={() => setOpen(open === id ? null : id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 hover:text-[var(--text-primary)]",
              open === id && "text-[var(--text-primary)]"
            )}
          >
            {label}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open === id && "rotate-180")} aria-hidden />
          </button>
        ))}
        <div className="flex gap-6 md:ml-auto">{children}</div>
      </div>
      <div ref={panel} className="scroll-mb-6">
        {items.map(({ id, body }) => (
          <div
            key={id}
            id={`pricing-${id}`}
            hidden={open !== id}
            className="mt-2 max-w-3xl rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]"
          >
            {body}
          </div>
        ))}
      </div>
    </footer>
  );
}
