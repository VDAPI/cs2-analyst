"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { usePanel } from "@/components/studio";
import type { DuoFactKey } from "@/lib/match/duo";
import { cn } from "@/lib/utils/cn";

/** The fact marked on the rounds. */
export interface Mark {
  key: DuoFactKey;
}

const MarkContext = createContext<{ mark: Mark | null; setMark: (mark: Mark | null) => void } | null>(null);

/** One mark for the header and the rounds below it. */
export function MarkProvider({ initial, children }: { initial: Mark | null; children: ReactNode }) {
  const [mark, setMark] = useState(initial);
  const value = useMemo(() => ({ mark, setMark }), [mark]);
  return <MarkContext.Provider value={value}>{children}</MarkContext.Provider>;
}

export function useMark() {
  const value = useContext(MarkContext);
  if (!value) throw new Error("useMark needs MarkProvider");
  return value;
}

/** Marks its rounds, or clears them when they are marked; opens the panel (`panel`) they are in. */
export function MarkButton({ mark, panel, className, onClassName, offClassName, children }: {
  mark: Mark;
  panel: string;
  className?: string;
  /** Added while its rounds are marked. */
  onClassName?: string;
  /** Added while they aren't. */
  offClassName?: string;
  children: ReactNode;
}) {
  const { mark: current, setMark } = useMark();
  const { open, show } = usePanel(panel);
  const on = open && current?.key === mark.key;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        setMark(on ? null : mark);
        show();
        // On a phone the facts stand under the rounds they mark.
        if (!on) setTimeout(() => document.querySelector("[data-marked]")?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 60);
      }}
      className={cn(
        "transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none",
        on ? "bg-[var(--surface-3)] shadow-[inset_0_-2px_0_var(--accent)]" : "hover:bg-[var(--surface-2)]",
        className,
        on ? onClassName : offClassName
      )}
    >
      {children}
    </button>
  );
}
