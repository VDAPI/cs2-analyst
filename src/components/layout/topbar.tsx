"use client";

import { Menu } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useT } from "@/lib/i18n/client";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { navRow } from "./nav-link";
import { useDesktop } from "./use-desktop";

/** Phone and tablet (<1024px); above that the sidebar holds all of it. On phones the menu opens from the bottom bar. */
export function Topbar({ onMenu, isAdmin }: { onMenu: () => void; isAdmin: boolean }) {
  const t = useT();
  const desktop = useDesktop();

  return (
    <header className="flex h-[var(--topbar-height)] shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--surface-1)] px-2 md:px-4 lg:hidden">
      <button type="button" onClick={onMenu} aria-label={t("nav.openMenu")} className={cn(navRow, "w-11 shrink-0 justify-center px-0 max-md:hidden")}>
        <Menu aria-hidden className="h-5 w-5" />
      </button>
      <Logo className="mr-auto max-md:pl-2" />
      {desktop === false && <NotificationBell />}
      <AccountMenu isAdmin={isAdmin} listClassName="right-2 top-[calc(var(--topbar-height)+4px)]" />
    </header>
  );
}
