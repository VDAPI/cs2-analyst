"use client";

import { usePathname } from "next/navigation";
import { LinkTabs } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/format";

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
    <LinkTabs
      label={t("admin.title")}
      className="max-sm:gap-0 max-sm:[&>a]:px-2.5 sm:px-2"
      items={TABS.map((tab) => ({
        href: tab.href,
        active: tab.href === "/admin" ? pathname === "/admin" : pathname.startsWith(tab.href),
        label: (
          <>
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
          </>
        ),
      }))}
    />
  );
}
