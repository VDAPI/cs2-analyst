"use client";

import { createContext, useContext, useState } from "react";
import { ChevronDown, Map as MapIcon } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

const FoldContext = createContext<{ open: boolean; toggle: () => void } | null>(null);

function useFold() {
  const value = useContext(FoldContext);
  if (!value) throw new Error("useFold needs Fold");
  return value;
}

/**
 * One statement of the prep sheet. On a phone it is two lines and a tap opens
 * the rest, so the whole sheet reads without scrolling past maps; from 640 px
 * of the frame everything but the small maps is on the screen.
 */
export function Fold({ start = false, children }: { /** Open on a phone from the start. */ start?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(start);
  return <FoldContext.Provider value={{ open, toggle: () => setOpen((o) => !o) }}>{children}</FoldContext.Provider>;
}

/** Phone only: the whole head of the statement (its `relative` parent) is the button. */
export function FoldCover({ title }: { title: string }) {
  const { open, toggle } = useFold();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-label={title}
      className="absolute inset-0 z-10 flex items-start justify-end px-3 py-3 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none @[40rem]/studio:hidden"
    >
      <ChevronDown aria-hidden className={cn("h-4 w-4 text-[var(--text-secondary)] transition-transform", !open && "-rotate-90")} />
    </button>
  );
}

/** Wide screens: shows the small map of this one statement. */
export function MapToggle({ title }: { title: string }) {
  const t = useT();
  const { open, toggle } = useFold();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-label={t("teamRival.showMap", { title })}
      className={cn(
        "hidden h-8 w-8 shrink-0 place-items-center rounded-md border transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11 @[40rem]/studio:grid",
        open ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
      )}
    >
      <MapIcon className="h-4 w-4" aria-hidden />
    </button>
  );
}

/** What a tap opens; `wide`: always there from 640 px of the frame. */
export function FoldBody({ wide = false, className, children }: { wide?: boolean; className?: string; children: React.ReactNode }) {
  const { open } = useFold();
  if (!open && !wide) return null;
  return <div className={cn(!open && "hidden @[40rem]/studio:block", className)}>{children}</div>;
}
