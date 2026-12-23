"use client";

import { useId, useRef } from "react";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { UserAvatar } from "@/components/ui";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import { NavLink, navRow } from "./nav-link";
import { accountItems, isActivePath } from "./nav-items";

interface AccountMenuProps {
  isAdmin: boolean;
  /** Shows the player's name next to the picture. */
  withName?: boolean;
  /** Where the list sits in the window; the button never moves, so no measuring. */
  listClassName: string;
}

/** Avatar button with settings, plan, language and sign-out. Native popover: Esc and a tap outside close it. */
export function AccountMenu({ isAdmin, withName, listClassName }: AccountMenuProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const t = useT();
  const id = useId();
  const list = useRef<HTMLDivElement>(null);

  if (!session?.user) {
    return (
      <span aria-hidden className={cn("p-1.5", withName && "flex-1")}>
        <span className="block h-8 w-8 rounded-full bg-[var(--surface-3)]" />
      </span>
    );
  }
  const name = session.user.name ?? "?";
  const items = accountItems(isAdmin);
  const current = items.some((i) => isActivePath(pathname, i.href));

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`${t("topbar.accountMenu")}: ${name}`}
        className={cn(
          navRow,
          "min-h-11 min-w-11 justify-center gap-2.5 px-1.5",
          withName && "flex-1 justify-start",
          current && "bg-[var(--accent-muted)] text-[var(--text-primary)]"
        )}
      >
        <UserAvatar name={name} image={session.user.image} size="sm" />
        {withName && <span className="truncate">{name}</span>}
      </button>
      <div
        ref={list}
        id={id}
        popover="auto"
        className={cn(
          "fixed inset-auto m-0 w-56 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] p-2 text-[var(--text-primary)]",
          listClassName
        )}
      >
        {items.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            active={isActivePath(pathname, item.href)}
            onClick={() => list.current?.hidePopover()}
          />
        ))}
        <div className="-mx-2 my-2 flex items-center justify-between gap-2 border-y border-[var(--border)] px-5 py-2 text-sm text-[var(--text-secondary)]">
          {t("topbar.language")}
          <LanguageSwitcher size="sm" />
        </div>
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className={cn(navRow, "w-full")}>
          <LogOut aria-hidden className="h-[18px] w-[18px] shrink-0 text-[var(--text-tertiary)]" />
          {t("topbar.signOut")}
        </button>
      </div>
    </>
  );
}
