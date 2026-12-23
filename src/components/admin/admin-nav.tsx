"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/format";
import { cn } from "@/lib/utils/cn";

const TABS: { href: string; label: MessageKey; short?: MessageKey }[] = [
  { href: "/admin", label: "admin.tabs.overview" },
  { href: "/admin/analyses", label: "admin.tabs.analyses" },
  { href: "/admin/users", label: "admin.tabs.users" },
  { href: "/admin/pro", label: "admin.tabs.pro", short: "admin.tabs.proShort" },
  { href: "/admin/ml", label: "admin.tabs.ml", short: "admin.tabs.mlShort" },
];

/** Sub-navigation of the admin panel; all tabs fit at 360 px. */
export function AdminNav({ failed }: { failed?: number }) {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav aria-label={t("admin.title")} className="-mx-1 overflow-x-auto px-1">
      <div className="flex gap-0.5 md:w-max md:gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-1">
        {TABS.map((tab) => {
          const active = tab.href === "/admin" ? pathname === "/admin" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-[13px] font-medium md:min-h-10 md:px-3 md:text-sm transition-colors",
                active
                  ? "bg-[var(--accent-muted)] text-[var(--accent-hover)]"
                  : "text-[var(--text-secondary)] hover:bg-[rgba(190,160,255,0.06)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.short ? (
                <>
                  <span className="md:hidden">{t(tab.short)}</span>
                  <span className="max-md:hidden">{t(tab.label)}</span>
                </>
              ) : (
                t(tab.label)
              )}
              {tab.href === "/admin/analyses" && failed ? (
                <span className="rounded-full bg-[var(--mistake-muted)] px-1.5 font-mono text-xs tabular-nums text-[var(--mistake)]">
                  {failed}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
