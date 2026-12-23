"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const EDGE = 12;

/** Bubble over the timeline at `x`; slides sideways to stay inside the window while its tail keeps pointing at `x`. */
export function TimelineTip({ x, children }: { x: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--shift", "0px");
    const box = el.getBoundingClientRect();
    const shift = Math.max(0, box.right - document.documentElement.clientWidth + EDGE) + Math.min(0, box.left - EDGE);
    el.style.setProperty("--shift", `${-shift}px`);
  });
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute bottom-[calc(100%+4px)] z-30 w-max rounded-lg border border-[var(--border-hover)] bg-[var(--surface-3)] px-3 py-2 shadow-[var(--shadow-lg)] [transform:translateX(calc(-50%+var(--shift)))]"
      style={{ left: x }}
    >
      {children}
      <span className="absolute -bottom-[5px] left-[calc(50%-var(--shift))] size-2 -translate-x-1/2 rotate-45 border-b border-r border-[var(--border-hover)] bg-[var(--surface-3)]" />
    </div>
  );
}
