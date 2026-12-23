"use client";

import { useRef } from "react";
import { Info } from "lucide-react";

/** (i) that opens on tap, click and Enter; closes with Escape or when focus leaves it. */
export function InfoTip({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  return (
    <details
      ref={ref}
      className={className}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        close();
        ref.current?.querySelector("summary")?.focus();
      }}
    >
      <summary
        aria-label={label}
        className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-md:h-11 max-md:w-11 [&::-webkit-details-marker]:hidden"
      >
        <Info className="h-4 w-4" aria-hidden />
      </summary>
      {/* Placed against the caller's `relative` box, so it never leaves a phone's screen. tabIndex keeps a tap inside from closing it. */}
      <div
        tabIndex={-1}
        className="absolute left-0 top-full z-20 mt-1 w-72 space-y-2 rounded-xl border border-[var(--border-hover)] bg-[var(--surface-3)] p-3 text-left text-xs leading-relaxed text-[var(--text-secondary)] shadow-[var(--shadow-lg)] outline-none"
      >
        {children}
      </div>
    </details>
  );
}
