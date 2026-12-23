"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { MobileDrawer } from "./mobile-drawer";
import { BottomNav } from "./bottom-nav";

/** Screens that take the whole window and bring their own way back (the 2D replay). */
const FULL_WINDOW = /^\/replay\/[^/]+$/;

/**
 * Signed-in app frame: sidebar ≥1024px, top bar + drawer below, bottom bar <768px.
 * `Studio` cancels the paddings of the inner frame with negative margins, so they change together.
 * On wide windows the frame stops at 1680 px and closes with a hairline; the hairline is a
 * shadow, so it only shows when there is empty space next to it.
 */
export function AppShell({ children, isAdmin = false }: { children: React.ReactNode; isAdmin?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** The button that opened the drawer; focus goes back to it. */
  const opener = useRef<HTMLElement | null>(null);

  function openDrawer() {
    opener.current = document.activeElement as HTMLElement | null;
    setDrawerOpen(true);
  }

  // The replay brings its own <main>.
  if (FULL_WINDOW.test(pathname)) return <div className="h-dvh overflow-hidden">{children}</div>;

  return (
    <div className="flex h-dvh overflow-hidden">
      <a
        href="#content"
        className="sr-only z-[70] rounded-md bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        {t("nav.skipToContent")}
      </a>
      <Sidebar isAdmin={isAdmin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={openDrawer} isAdmin={isAdmin} />
        <main id="content" tabIndex={-1} className="relative outline-none min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden animate-page-enter">
          <div className="min-h-full max-w-[1680px] px-4 pb-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+24px)] pt-4 shadow-[1px_0_0_var(--border)] md:px-6 md:pb-6 md:pt-6 lg:px-8">
            {children}
          </div>
        </main>
      </div>
      <BottomNav onMore={openDrawer} />
      <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} returnFocus={() => opener.current?.focus()} />
    </div>
  );
}
