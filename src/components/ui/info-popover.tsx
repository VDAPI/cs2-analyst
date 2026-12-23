"use client";

import { useId, useRef } from "react";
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

  function place() {
    const anchor = button.current?.getBoundingClientRect();
    const el = panel.current;
    if (!anchor || !el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const { innerWidth, innerHeight } = window;
    const left = Math.min(Math.max(anchor.left + anchor.width / 2 - w / 2, MARGIN), innerWidth - w - MARGIN);
    const below = anchor.bottom + GAP;
    const top = below + h <= innerHeight - MARGIN ? below : Math.max(MARGIN, anchor.top - GAP - h);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={label}
        className={cn(
          "group/i relative inline-grid h-6 w-6 shrink-0 place-items-center align-middle focus-visible:outline-none after:absolute after:-inset-2.5 after:content-['']",
          className
        )}
      >
        <span
          aria-hidden
          className="grid h-[18px] w-[18px] place-items-center rounded-full border border-[var(--text-tertiary)] font-mono text-[11px] font-medium leading-none text-[var(--text-secondary)] group-hover/i:border-[var(--text-primary)] group-hover/i:text-[var(--text-primary)] group-focus-visible/i:shadow-[0_0_0_3px_var(--accent-glow)]"
        >
          i
        </span>
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="note"
        onToggle={(e) => {
          if (e.newState === "open") place();
        }}
        className="fixed inset-auto m-0 w-max max-w-[min(320px,calc(100vw-24px))] rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] px-3 py-2 text-left font-sans text-[13px] font-normal normal-case leading-snug tracking-normal text-[var(--text-primary)] shadow-[var(--shadow-md)]"
      >
        {children}
      </div>
    </>
  );
}
