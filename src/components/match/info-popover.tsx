"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Distance the bubble keeps from the screen edge. */
const EDGE_PX = 12;

/**
 * The (i) button: explanations live here instead of on the screen. Opens on
 * tap or click (a hover tooltip never works on a phone), closes on Escape or a
 * click outside, and shifts sideways so it stays on a 360 px screen.
 */
export function InfoPopover({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open || !bubble.current) return;
    const r = bubble.current.getBoundingClientRect();
    const left = r.left - shift;
    const right = r.right - shift;
    const width = document.documentElement.clientWidth;
    setShift(left < EDGE_PX ? EDGE_PX - left : right > width - EDGE_PX ? width - EDGE_PX - right : 0);
    // Measured once per opening; `shift` is subtracted, so it can't feed back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <span ref={root} className={cn("relative inline-flex", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label ?? t("raport.wspolne.info")}
        onClick={() => setOpen((o) => !o)}
        className="group -m-2 flex h-9 w-9 items-center justify-center rounded-full focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
      >
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-[var(--border-hover)] font-mono text-[11px] font-semibold leading-none text-[var(--text-tertiary)] group-hover:border-[var(--accent)] group-hover:text-[var(--text-primary)] group-aria-expanded:border-[var(--accent)] group-aria-expanded:text-[var(--text-primary)]">
          i
        </span>
      </button>
      {open && (
        <span
          id={id}
          ref={bubble}
          role="note"
          style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
          className="absolute left-1/2 top-full z-30 mt-2 block w-max max-w-[min(280px,calc(100vw-24px))] whitespace-normal rounded-lg border border-[var(--border-hover)] bg-[var(--surface-3)] px-3 py-2.5 text-left font-sans text-[13px] font-normal normal-case leading-snug tracking-normal text-[var(--text-secondary)] shadow-[var(--shadow-lg)]"
        >
          {children}
        </span>
      )}
    </span>
  );
}
