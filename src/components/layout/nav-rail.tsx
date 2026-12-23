"use client";

import { useRef } from "react";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils/cn";
import { NavLink, navRow } from "./nav-link";
import { activeGroupId, dailyItems, isActivePath, menuGroups, type NavGroup } from "./nav-items";
import { useT } from "@/lib/i18n/client";

/** Name of an icon button, on hover and on keyboard focus. */
export function RailTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="right"
          sideOffset={12}
          className="z-50 rounded-md border border-[var(--border-hover)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)]"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Menu of the collapsed sidebar: everyday screens as icons, each category as an icon that opens its list. */
export function NavRail() {
  const pathname = usePathname();
  const t = useT();
  const currentGroup = activeGroupId(pathname);

  return (
    <>
      <ul aria-label={t("nav.groupDaily")} className="p-2">
        {dailyItems.map((item) => (
          <li key={item.href}>
            <RailTip label={t(item.labelKey)}>
              <NavLink item={item} active={isActivePath(pathname, item.href)} compact />
            </RailTip>
          </li>
        ))}
      </ul>
      <div className="border-y border-[var(--border)] p-2">
        {menuGroups.map((group) => (
          <RailCategory key={group.id} group={group} current={group.id === currentGroup} />
        ))}
      </div>
    </>
  );
}

function RailCategory({ group, current }: { group: NavGroup; current: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const Icon = group.icon;
  const label = t(group.labelKey);
  const byPointer = useRef(false);

  return (
    <DropdownMenu.Root modal={false}>
      <RailTip label={label}>
        <DropdownMenu.Trigger
          aria-label={label}
          className={cn(
            navRow,
            "w-full justify-center px-0 data-[state=open]:bg-[var(--surface-2)]",
            current && "bg-[var(--accent-muted)] hover:bg-[var(--accent-muted)]"
          )}
        >
          <Icon aria-hidden className={cn("h-[18px] w-[18px]", current ? "text-[var(--accent-hover)]" : "text-[var(--text-tertiary)]")} />
        </DropdownMenu.Trigger>
      </RailTip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="right"
          align="start"
          sideOffset={12}
          collisionPadding={8}
          onPointerUp={() => (byPointer.current = true)}
          // Focus goes back to the icon only for the keyboard; after a click it would leave the name hanging.
          onCloseAutoFocus={(e) => {
            if (byPointer.current) e.preventDefault();
            byPointer.current = false;
          }}
          className="z-50 w-56 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] p-2"
        >
          <DropdownMenu.Label className="px-3 pb-2 pt-1 font-display text-[13px] font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">
            {label}
          </DropdownMenu.Label>
          {group.items.map((item) => (
            <DropdownMenu.Item key={item.href} asChild disabled={item.soon}>
              <NavLink item={item} active={isActivePath(pathname, item.href)} />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
