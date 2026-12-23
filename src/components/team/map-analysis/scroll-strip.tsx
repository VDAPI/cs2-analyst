"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils/cn";

/** One line that scrolls sideways: the edge with more behind it fades, and the pressed button stays in view. */
export function ScrollStrip({ label, active, className, children }: { label: string; /** Changes with the pressed button. */ active: number | string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const next = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 };
    setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const on = el.querySelector("[aria-pressed=true]")?.getBoundingClientRect();
    // Only this strip moves, never the page.
    if (on && (on.left < box.left + 8 || on.right > box.right - 32)) el.scrollLeft += on.left - box.left - box.width / 3;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [active]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      onScroll={measure}
      style={{ maskImage: more.left || more.right ? `linear-gradient(to right, ${more.left ? "transparent" : "black"}, black 2.5rem, black calc(100% - 2.5rem), ${more.right ? "transparent" : "black"})` : undefined }}
      className={cn("overflow-x-auto", className)}
    >
      {children}
    </div>
  );
}
