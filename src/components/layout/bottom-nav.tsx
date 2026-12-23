"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { accountItems, navGroups, mobilePrimaryHrefs, isActivePath } from "./nav-items";
import { useT } from "@/lib/i18n/client";

const primaryItems = navGroups
  .flatMap((g) => g.items)
  .filter((i) => mobilePrimaryHrefs.includes(i.href))
  .sort((a, b) => mobilePrimaryHrefs.indexOf(a.href) - mobilePrimaryHrefs.indexOf(b.href));

const cell = (active: boolean) =>
  cn(
    "flex h-full w-full flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none",
    active ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-transparent text-[var(--text-tertiary)]"
  );

/** Mobile (<768px) bottom bar: four main destinations plus "Więcej" for the drawer. */
export function BottomNav({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const t = useT();
  // Account screens are marked on the avatar in the top bar.
  const moreActive = ![...primaryItems, ...accountItems(true)].some((i) => isActivePath(pathname, i.href));

  return (
    <nav
      aria-label={t("nav.bottomNav")}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--border)] bg-[var(--surface-1)] pb-safe md:hidden"
    >
      <ul className="grid h-[var(--bottom-nav-height)] grid-cols-5">
        {primaryItems.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href} className="min-w-0">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={cell(active)}>
                <Icon aria-hidden className={cn("h-5 w-5", active && "text-[var(--accent-hover)]")} />
                <span className="max-w-full truncate px-1">{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
        <li className="min-w-0">
          <button type="button" onClick={onMore} className={cell(moreActive)}>
            <Menu aria-hidden className={cn("h-5 w-5", moreActive && "text-[var(--accent-hover)]")} />
            {t("nav.more")}
          </button>
        </li>
      </ul>
    </nav>
  );
}
