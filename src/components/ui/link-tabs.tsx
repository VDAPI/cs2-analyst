import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export interface LinkTab {
  href: string;
  label: React.ReactNode;
  active: boolean;
}

/**
 * Tabs that are links (`?tab=…`): the server renders only the open one, and the
 * address can be shared. Same look as `Tabs`, which switch on the client.
 */
export function LinkTabs({ items, label, className }: { items: LinkTab[]; label: string; className?: string }) {
  return (
    <nav
      aria-label={label}
      className={cn("flex max-w-full gap-1 overflow-x-auto border-b border-[var(--border)] [scrollbar-width:none]", className)}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          scroll={false}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition-colors duration-150 focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none md:min-h-10 pointer-coarse:min-h-11",
            item.active
              ? "border-[var(--accent)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
