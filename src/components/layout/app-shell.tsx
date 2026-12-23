"use client";

import { useState } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { MobileDrawer } from "./mobile-drawer";
import { BottomNav } from "./bottom-nav";

/**
 * Signed-in app frame: sidebar ≥1024px, top bar + drawer below, bottom bar <768px.
 * `Studio` cancels the paddings of the inner frame with negative margins, so they change together.
 * On wide windows the frame stops at 1680 px and closes with a hairline; the hairline is a
 * shadow, so it only shows when there is empty space next to it.
 */
export function AppShell({ children, isAdmin = false }: { children: React.ReactNode; isAdmin?: boolean }) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar isAdmin={isAdmin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setDrawerOpen(true)} isAdmin={isAdmin} />
        <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden animate-page-enter">
          <div className="min-h-full max-w-[1680px] px-4 pb-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+24px)] pt-4 shadow-[1px_0_0_var(--border)] md:px-6 md:pb-6 md:pt-6 lg:px-8">
            {children}
          </div>
        </main>
      </div>
      <BottomNav onMore={() => setDrawerOpen(true)} />
      <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} isAdmin={isAdmin} />
    </div>
  );
}
