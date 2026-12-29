"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils/cn";

export interface FilterOption {
  label: string;
  href: string;
  active: boolean;
  /** Colour of the open option: a side's own. */
  tone?: "CT" | "T";
  /** How many rounds it has. */
  n?: number;
}

/** A filter with many values: a native select whose options are addresses. */
export function FilterSelect({ label, options, quiet, className }: { label: string; options: FilterOption[]; /** Not a filter: no violet when it is off the first option. */ quiet?: boolean; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const current = options.findIndex((o) => o.active);
  return (
    <select
      aria-label={label}
      aria-busy={pending}
      value={Math.max(0, current)}
      onChange={(e) => {
        const { href } = options[Number(e.target.value)];
        start(() => router.push(href, { scroll: false }));
      }}
      className={cn(
        "h-8 min-w-0 max-w-full rounded-md border bg-[var(--surface-1)] pl-2 pr-1 text-sm focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
        current > 0 && !quiet ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)]",
        pending && "opacity-60",
        className
      )}
    >
      {options.map((o, i) => (
        <option key={o.href} value={i}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** A filter with two to five values, all visible. */
export function FilterTabs({ label, options }: { label: string; options: FilterOption[] }) {
  return (
    <nav aria-label={label} className="flex max-w-full shrink-0 overflow-x-auto rounded-md border border-[var(--border)] [scrollbar-width:none]">
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          scroll={false}
          aria-current={o.active ? "true" : undefined}
          className={cn(
            "inline-flex h-[30px] items-center whitespace-nowrap px-2 text-sm font-medium transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11",
            o.active ? "bg-[var(--surface-3)] text-[var(--text-primary)]" : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]",
            o.active && o.tone === "CT" && "text-[var(--ct-blue)]",
            o.active && o.tone === "T" && "text-[var(--t-gold)]"
          )}
        >
          {o.label}
          {o.n != null && <span className="ml-1.5 font-mono tabular-nums">{o.n}</span>}
        </Link>
      ))}
    </nav>
  );
}

export interface FilterChip extends FilterOption {
  n: number;
}

/** A filter that is also the answer: every value with how many rounds it has. The open chip opens everything back. */
export function FilterChips({ label, options }: { label: string; options: FilterChip[] }) {
  return (
    <nav aria-label={label} className="w-full">
      <h3 className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">{label}</h3>
      <div className="flex gap-1.5 max-sm:-mx-3 max-sm:overflow-x-auto max-sm:px-3 max-sm:[scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-x-3 sm:gap-y-0.5">
      {options.map((o) => (
        <Link
          key={o.label}
          href={o.href}
          scroll={false}
          aria-current={o.active ? "true" : undefined}
          className={cn(
            "inline-flex min-h-8 shrink-0 items-center gap-2 rounded-md border px-2 text-[13px] leading-4 sm:-ml-2 sm:min-h-7 transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11",
            o.active ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-hover)] sm:border-transparent sm:hover:bg-[var(--surface-2)]"
          )}
        >
          <b className="font-mono text-sm font-semibold tabular-nums">{o.n}</b>
          {o.label}
        </Link>
      ))}
      </div>
    </nav>
  );
}
