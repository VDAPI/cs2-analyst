"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { iconButton } from "./styles";

/** An icon button with a small panel; closes on a click outside and on Escape. */
export function Menu({
  icon,
  label,
  up,
  children,
}: {
  icon: ReactNode;
  label: string;
  /** Opens above the button. */
  up?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      if (root.current?.contains(document.activeElement)) button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative flex">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(iconButton, open && "bg-[var(--accent-muted)] text-[var(--accent-hover)]")}
      >
        {icon}
      </button>
      {open && (
        <div
          role="group"
          data-menu-open
          aria-label={label}
          className={cn(
            "absolute right-0 z-40 max-h-[calc(100dvh-64px)] min-w-44 overflow-y-auto rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-1.5 shadow-[var(--shadow-lg)]",
            up ? "bottom-full mb-2" : "top-full mt-1"
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const item =
  "flex min-h-11 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--surface-3)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-50";

export function MenuItem({ icon, hint, disabled, onClick, children }: { icon: ReactNode; hint?: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={item} disabled={disabled} onClick={onClick}>
      <span className="text-[var(--text-secondary)]">{icon}</span>
      <span>
        {children}
        {hint && <span className="block text-xs text-[var(--text-tertiary)]">{hint}</span>}
      </span>
    </button>
  );
}

export function MenuCheck({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cn(item, !checked && "text-[var(--text-tertiary)]")}>
      <span
        className={cn(
          "flex h-5 w-5 items-center justify-center rounded-md border-[1.5px]",
          checked ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--text-tertiary)]"
        )}
      >
        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
      </span>
      {children}
    </button>
  );
}
