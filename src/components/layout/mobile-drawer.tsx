"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Logo } from "./logo";
import { NavGroups } from "./nav-groups";
import { NavLink, navRow } from "./nav-link";
import { accountItems, isActivePath } from "./nav-items";
import { useT } from "@/lib/i18n/client";

interface MobileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Puts the focus back on the button that opened the drawer. */
  returnFocus: () => void;
  isAdmin: boolean;
}

/** Full navigation for screens below 1024px (opened from the top bar or the "Więcej" tab). */
export function MobileDrawer({ open, onOpenChange, returnFocus, isAdmin }: MobileDrawerProps) {
  const pathname = usePathname();
  const t = useT();
  const close = () => onOpenChange(false);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)] animate-fade-in lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            returnFocus();
          }}
          className="fixed inset-y-0 left-0 z-[61] flex w-[min(300px,85vw)] flex-col border-r border-[var(--border)] bg-[var(--surface-1)] animate-fade-in focus:outline-none lg:hidden"
        >
          <Dialog.Title className="sr-only">{t("nav.menu")}</Dialog.Title>
          <div className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between border-b border-[var(--border)] pl-4 pr-2">
            <Logo onClick={close} />
            <Dialog.Close aria-label={t("nav.closeMenu")} className={cn(navRow, "w-11 justify-center px-0")}>
              <X aria-hidden className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <nav aria-label={t("nav.mainNav")} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <NavGroups onNavigate={close} />
            <ul aria-label={t("nav.groupAccount")} className="mt-auto p-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
              {accountItems(isAdmin).map((item) => (
                <li key={item.href}>
                  <NavLink item={item} active={isActivePath(pathname, item.href)} onClick={close} />
                </li>
              ))}
            </ul>
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
