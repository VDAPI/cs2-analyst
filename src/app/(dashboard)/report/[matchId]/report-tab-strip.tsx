"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Keeps the open tab in sight on a phone, where the tabs scroll sideways. */
export function ReportTabStrip({ open, children }: { open: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const nav = root.current?.querySelector("nav");
    const tab = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !tab) return;
    const [box, at] = [nav.getBoundingClientRect(), tab.getBoundingClientRect()];
    nav.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
  }, [open]);
  return (
    <div ref={root} data-tour="all">
      {children}
    </div>
  );
}
