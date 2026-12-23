"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { NavLink, navRow } from "./nav-link";
import { activeGroupId, dailyItems, isActivePath, menuGroups, type NavGroup } from "./nav-items";
import { usePanelState } from "@/components/studio/panel-state";
import { useT } from "@/lib/i18n/client";

/**
 * Menu of the sidebar and the drawer: everyday screens on top, then categories.
 * What the player opened or shut is remembered; the current screen's category
 * also opens by itself, but only while the player is in it.
 */
export function NavGroups({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useT();
  const currentGroup = activeGroupId(pathname);
  // Kept with the panels in the cookie, so the server renders the same menu. There
  // "shut" means "not in its usual state", and a category is usually shut.
  const { shut: opened, toggle } = usePanelState();
  const [shutHere, setShutHere] = useState<string | null>(null);

  // Leaving a category forgets that it was shut while the player was in it.
  const [lastGroup, setLastGroup] = useState(currentGroup);
  if (lastGroup !== currentGroup) {
    setLastGroup(currentGroup);
    setShutHere(null);
  }

  const stateId = (id: string) => `nav.${id}`;
  const isOpen = (id: string) => (id === currentGroup ? shutHere !== id : opened.includes(stateId(id)));

  function toggleGroup(id: string) {
    if (id !== currentGroup) return toggle(stateId(id));
    const shutting = isOpen(id);
    setShutHere(shutting ? id : null);
    if (shutting && opened.includes(stateId(id))) toggle(stateId(id));
  }

  return (
    <>
      <ul aria-label={t("nav.groupDaily")} className="p-2">
        {dailyItems.map((item) => (
          <li key={item.href}>
            <NavLink item={item} active={isActivePath(pathname, item.href)} onClick={onNavigate} />
          </li>
        ))}
      </ul>
      {menuGroups.map((group) => (
        <NavCategory
          key={group.id}
          group={group}
          open={isOpen(group.id)}
          current={group.id === currentGroup}
          onToggle={() => toggleGroup(group.id)}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}

interface NavCategoryProps {
  group: NavGroup;
  open: boolean;
  /** The current screen is in this category. */
  current: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}

function NavCategory({ group, open, current, onToggle, onNavigate }: NavCategoryProps) {
  const pathname = usePathname();
  const t = useT();
  const Icon = group.icon;
  const listId = `nav-group-${group.id}`;

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    const category = e.currentTarget.parentElement;
    onToggle();
    // The last categories open below the edge of a short window.
    requestAnimationFrame(() => category?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <div className="border-t border-[var(--border)] p-2 last-of-type:border-b">
      <button
        type="button"
        onClick={handleClick}
        aria-expanded={open}
        aria-controls={listId}
        className={cn(navRow, "w-full", current && "text-[var(--text-primary)]")}
      >
        <Icon
          aria-hidden
          className={cn("h-[18px] w-[18px] shrink-0", current ? "text-[var(--accent-hover)]" : "text-[var(--text-tertiary)]")}
        />
        <span className="truncate font-display text-[13px] font-semibold uppercase tracking-[0.08em]">{t(group.labelKey)}</span>
        <ChevronDown
          aria-hidden
          className={cn("ml-auto h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150", !open && "-rotate-90")}
        />
      </button>
      <ul id={listId} hidden={!open}>
        {group.items.map((item) => (
          <li key={item.href}>
            <NavLink item={item} active={isActivePath(pathname, item.href)} onClick={onNavigate} />
          </li>
        ))}
      </ul>
    </div>
  );
}
