"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

/**
 * A button that opens a small panel under it (player picker, "how to read").
 * The panel stays mounted: the report guide inside it keeps running after the
 * panel closes, so its own fixed layers opt back into being visible.
 */
export function ReportMenu({
  trigger,
  label,
  align = "left",
  className,
  panelClassName,
  children,
}: {
  trigger: ReactNode;
  label: string;
  align?: "left" | "right";
  className: string;
  panelClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        className={cn("transition-colors duration-150 focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none", className)}
      >
        {trigger}
      </button>
      <div
        onClick={(e) => (e.target as HTMLElement).closest("a, button") && setOpen(false)}
        className={cn(
          "absolute top-full mt-1.5 max-w-[calc(100vw-32px)] rounded-xl border border-[var(--border-hover)] bg-[var(--surface-3)] p-1.5 shadow-[var(--shadow-lg)]",
          align === "right" ? "right-0" : "left-0",
          open ? "z-40 animate-fade-in" : "invisible [&_.fixed]:visible",
          panelClassName
        )}
      >
        {children}
      </div>
    </div>
  );
}
