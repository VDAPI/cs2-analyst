import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export interface LinkTab {
  href: string;
  label: string;
  active: boolean;
  /** Small number after the label. */
  count?: number;
}

/**
 * Tabs that are links (`?tab=…`): the server renders only the open tab, so a
 * screen's other sections cost nothing until someone opens them. Scrolls
 * sideways inside itself on a phone.
 */
export function LinkTabs({ items, label, className }: { items: LinkTab[]; label: string; className?: string }) {
  return (
    <nav
      aria-label={label}
      className={cn("-mx-4 flex gap-1 overflow-x-auto border-b border-[var(--border)] px-4 [scrollbar-width:none] md:mx-0 md:px-0", className)}
    >
      {items.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          scroll={false}
          aria-current={tab.active ? "page" : undefined}
          className="-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 text-sm text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-[current=page]:border-[var(--accent)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--text-primary)]"
        >
          {tab.label}
          {tab.count != null && <span className="font-mono text-xs text-[var(--text-tertiary)]">{tab.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
