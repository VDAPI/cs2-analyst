import Link from "next/link";
import { cn } from "@/lib/utils/cn";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** Maps as links with how many demos each has; the open one has the violet frame. */
export function MapPicker({
  items,
  label,
  className,
}: {
  items: Array<{ map: string; matches: number; href: string; active: boolean }>;
  /** Name of the group for screen readers. */
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("flex max-w-full gap-2 overflow-x-auto [scrollbar-width:none]", className)}>
      {items.map((m) => (
        <Link
          key={m.map}
          href={m.href}
          scroll={false}
          aria-current={m.active ? "page" : undefined}
          className={cn(
            "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 text-sm font-medium transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
            m.active
              ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
              : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mapThumbUrl(m.map)} alt="" className="h-6 w-6 object-contain" />
          {mapDisplayName(m.map)}
          <span className="font-mono tabular-nums text-[var(--text-tertiary)]">{m.matches}</span>
        </Link>
      ))}
    </nav>
  );
}
