"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils/cn";

const MARGIN = 12;
const GAP = 6;

/**
 * The (i) button: details that don't deserve space on the screen. Opens on
 * click and tap (never on hover alone), closes with Esc or a tap outside, and
 * always stays inside the window. Native popover, so it also works above
 * dialogs and inside scrolling cards.
 */
export function InfoPopover({
  label,
  children,
  className,
}: {
  /** What the details are about, for screen readers: "Jak liczymy ADR". */
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = button.current?.getBoundingClientRect();
      const el = panel.current;
      if (!anchor || !el) return;
      const { offsetWidth: w, offsetHeight: h } = el;
      const { innerWidth, innerHeight } = window;
      if (anchor.bottom < 0 || anchor.top > innerHeight) {
        el.hidePopover();
        return;
      }
      const left = Math.min(Math.max(anchor.left + anchor.width / 2 - w / 2, MARGIN), innerWidth - w - MARGIN);
      const below = anchor.bottom + GAP;
      const top = below + h <= innerHeight - MARGIN ? below : anchor.top - GAP - h;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    place();
    // Capture: scrolling inside a table or a panel moves the button too.
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        // The id can differ from the server's when a page streams in; both ends keep the server's.
        suppressHydrationWarning
        aria-label={label}
        className={cn(
          "group/i relative inline-grid h-6 w-6 shrink-0 place-items-center align-middle focus-visible:outline-none after:absolute after:-inset-2.5 after:content-['']",
          className
        )}
      >
        <span
          aria-hidden
          className="grid h-[18px] w-[18px] place-items-center rounded-full border border-[var(--text-tertiary)] font-mono text-xs font-medium leading-none text-[var(--text-secondary)] group-hover/i:border-[var(--text-primary)] group-hover/i:text-[var(--text-primary)] group-focus-visible/i:shadow-[0_0_0_2px_var(--accent)]"
        >
          i
        </span>
      </button>
      <div
        ref={panel}
        id={id}
        suppressHydrationWarning
        popover="auto"
        role="note"
        onToggle={(e) => setOpen(e.newState === "open")}
        className="fixed inset-auto m-0 w-max max-w-[min(320px,calc(100vw-24px))] rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] whitespace-normal px-3 py-2 text-left font-sans text-[13px] font-normal normal-case leading-snug tracking-normal text-[var(--text-primary)] shadow-[var(--shadow-md)]"
      >
        {children}
      </div>
    </>
  );
}
