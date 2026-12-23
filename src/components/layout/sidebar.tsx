"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { usePanel } from "@/components/studio/panel-state";
import { useT } from "@/lib/i18n/client";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { NavGroups } from "./nav-groups";
import { NavRail, RailTip } from "./nav-rail";
import { navRow } from "./nav-link";
import { useDesktop } from "./use-desktop";

/** Desktop frame (≥1024px): menu, notifications and account in one column, so the screen gets the full height. */
export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  const t = useT();
  const desktop = useDesktop();
  // Same cookie as the panels, so the server already renders the right width.
  const { open, toggle } = usePanel("app.sidebar");
  const collapsed = !open;

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = t(collapsed ? "nav.expandMenu" : "nav.collapseMenu");

  return (
    <Tooltip.Provider delayDuration={200}>
      <aside
        className={cn(
          "relative z-40 hidden h-full shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-1)] lg:flex",
          collapsed ? "w-[var(--sidebar-collapsed)]" : "w-[var(--sidebar-width)]"
        )}
      >
        <div className={cn("flex h-16 shrink-0 items-center border-b border-[var(--border)]", collapsed ? "justify-center" : "px-4")}>
          <Logo compact={collapsed} />
        </div>
        <nav aria-label={t("nav.mainNav")} className="min-h-0 flex-1 overflow-y-auto">
          {collapsed ? <NavRail /> : <NavGroups />}
        </nav>
        <div className={cn("flex items-center gap-1 border-t border-[var(--border)] p-2", collapsed && "flex-col-reverse")}>
          <AccountMenu
            isAdmin={isAdmin}
            withName={!collapsed}
            listClassName={collapsed ? "bottom-2 left-[calc(var(--sidebar-collapsed)+8px)]" : "bottom-16 left-2"}
          />
          {desktop && (
            <NotificationBell
              listClassName={cn(
                "sm:right-auto sm:top-auto sm:mt-0",
                collapsed ? "sm:bottom-0 sm:left-full sm:ml-[22px]" : "sm:bottom-full sm:left-0 sm:mb-3"
              )}
            />
          )}
          <RailTip label={toggleLabel}>
            <button
              type="button"
              onClick={toggle}
              aria-label={toggleLabel}
              className={cn(navRow, "w-9 shrink-0 justify-center px-0 text-[var(--text-tertiary)] pointer-coarse:w-11")}
            >
              <ToggleIcon aria-hidden className="h-[18px] w-[18px]" />
            </button>
          </RailTip>
        </div>
      </aside>
    </Tooltip.Provider>
  );
}
