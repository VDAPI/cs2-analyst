"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface NamedDot {
  /** % of the axis. */
  pos: number;
  /** px from the line, down is positive. */
  y: number;
  text: string;
}

/** Farther than this (px) from every dot a tap means none of them. */
const REACH = 26;

/** Says who a dot is: the nearest one to a tap or to the mouse gets its name and value above it. */
export function AxisNames({ dots, className, children }: { dots: NamedDot[]; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    if (shown == null) return;
    const away = (e: Event) => !root.current?.contains(e.target as Node) && setShown(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [shown]);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top - box.height / 2];
    const far = dots.map((d) => Math.hypot((d.pos / 100) * box.width - x, d.y - y));
    const nearest = far.indexOf(Math.min(...far));
    setShown(far[nearest] <= REACH ? nearest : null);
  };
  const dot = shown == null ? null : dots[shown];
  return (
    <div
      ref={root}
      className={cn("relative", className)}
      onPointerDown={point}
      onPointerMove={(e) => e.pointerType === "mouse" && point(e)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setShown(null)}
    >
      {children}
      {dot && (
        <span
          role="status"
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-[var(--border-hover)] bg-[var(--surface-3)] px-2 py-1 text-[13px] font-medium leading-4 text-[var(--text-primary)]"
          style={{ left: `${dot.pos}%`, bottom: `calc(50% + ${14 - dot.y}px)`, transform: `translateX(-${dot.pos}%)` }}
        >
          {dot.text}
        </span>
      )}
    </div>
  );
}
