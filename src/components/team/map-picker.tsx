import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** Maps as links with how many demos (or `unit`s) each has; the open one has the violet frame. Narrower on a phone, where a rival's map, button and menu share one row. */
export async function MapPicker({
  items,
  label,
  unit = "demos",
  className,
}: {
  items: Array<{ map: string; matches: number | null; href: string; active: boolean }>;
  /** Name of the group for screen readers. */
  label: string;
  /** What `matches` counts. */
  unit?: "demos" | "matches" | "tactics";
  className?: string;
}) {
  const { t, locale } = await getT();
  return (
    <nav aria-label={label} className={cn("flex max-w-full gap-2 overflow-x-auto [scrollbar-width:none]", className)}>
      {items.map((m) => (
        <Link
          key={m.map}
          href={m.href}
          scroll={false}
          aria-current={m.active ? "page" : undefined}
          className={cn(
            "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 text-sm font-medium max-sm:gap-1 max-sm:px-1.5 max-sm:text-[13px] transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
            m.active
              ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
              : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
          )}
        >
          {mapDisplayName(m.map)}
          {m.matches != null && <span className="font-normal max-sm:text-xs tabular-nums text-[var(--text-secondary)]">{t(`teamOverview.count.${unit}.${pluralForm(locale, m.matches)}`, { n: m.matches })}</span>}
        </Link>
      ))}
    </nav>
  );
}
