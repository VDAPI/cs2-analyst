import Link from "next/link";
import { cn } from "@/lib/utils/cn";
import type { NavItem } from "./nav-items";
import { useT } from "@/lib/i18n/client";

/** One row or icon button of the menu: size, hover and focus shared by links and buttons. */
export const navRow =
  "flex min-h-9 min-w-0 items-center gap-3 rounded-md px-3 text-sm text-[var(--text-secondary)] transition-colors duration-150 max-lg:min-h-11 pointer-coarse:min-h-11 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none data-[highlighted]:bg-[var(--surface-2)] data-[highlighted]:text-[var(--text-primary)] data-[highlighted]:outline-none";

interface NavLinkProps extends Omit<React.ComponentProps<typeof Link>, "href"> {
  item: NavItem;
  active: boolean;
  /** Icon only; the label stays for screen readers. */
  compact?: boolean;
}

/** Extra props go to the element, so Radix menus and tooltips can wrap it with `asChild`. */
export function NavLink({ item, active, compact, className, ...props }: NavLinkProps) {
  const t = useT();
  const Icon = item.icon;
  const row = cn(navRow, compact && "justify-center px-0", className);

  if (item.soon) {
    return (
      <span aria-disabled className={cn(row, "pointer-events-none text-[var(--text-disabled)]")}>
        <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
        <span className={compact ? "sr-only" : "truncate"}>{t(item.labelKey)}</span>
        {!compact && <span className="ml-auto text-xs">{t("common.soon")}</span>}
      </span>
    );
  }

  return (
    <Link
      {...props}
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(row, active && "bg-[var(--accent-muted)] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-muted)]")}
    >
      <Icon aria-hidden className={cn("h-[18px] w-[18px] shrink-0", active ? "text-[var(--accent-hover)]" : "text-[var(--text-tertiary)]")} />
      <span className={compact ? "sr-only" : "truncate"}>{t(item.labelKey)}</span>
    </Link>
  );
}
