"use client";

import { useEffect, useRef } from "react";

/** The tab strip scrolls sideways on a phone: keeps the open tab in sight. */
export function OpenTabInView({ tab, children }: { tab: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = ref.current?.querySelector<HTMLElement>("[aria-current=page]");
    const strip = open?.parentElement;
    if (!open || !strip) return;
    const [a, b] = [open.getBoundingClientRect(), strip.getBoundingClientRect()];
    strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [tab]);
  return <div ref={ref}>{children}</div>;
}
