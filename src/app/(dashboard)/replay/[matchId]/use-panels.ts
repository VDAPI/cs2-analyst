"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Parts of the replay screen that fold away; remembered in the browser. */
export type PanelId = "left" | "right" | "ct" | "t" | "kills" | "lists";

const KEY = "cs2a:replay-folded";
const listeners = new Set<() => void>();
let cache: { raw: string | null; folded: ReadonlySet<string> } = { raw: null, folded: new Set() };

function read(): ReadonlySet<string> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.folded; // storage blocked: this visit only
  }
  if (raw !== cache.raw) cache = { raw, folded: new Set((raw ?? "").split(",").filter(Boolean)) };
  return cache.folded;
}

const NONE: ReadonlySet<string> = new Set();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

export function usePanel(id: PanelId): [open: boolean, toggle: () => void] {
  const folded = useSyncExternalStore(subscribe, read, () => NONE);
  const toggle = useCallback(() => {
    const next = new Set(read());
    if (!next.delete(id)) next.add(id);
    const raw = [...next].join(",");
    cache = { raw, folded: next };
    try {
      localStorage.setItem(KEY, raw);
    } catch {
      // storage blocked: still folds for this visit
    }
    listeners.forEach((cb) => cb());
  }, [id]);
  return [!folded.has(id), toggle];
}

const media = (query: string) => ({
  subscribe: (cb: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
  },
  matches: () => window.matchMedia(query).matches,
});
const wide = media("(min-width: 1024px)");
/** The same condition as the grid in replay-viewer.tsx. */
const sideways = media("(min-width: 560px) and (max-width: 1023px) and (max-height: 520px)");

/** Side panels fit; below that the lists are tabs under the map. Null before the first paint in the browser. */
export function useWide(): boolean | null {
  return useSyncExternalStore<boolean | null>(wide.subscribe, wide.matches, () => null);
}

/** Phone on its side: the bar and the lists stand in a column next to the map. */
export function useSideways(): boolean {
  return useSyncExternalStore(sideways.subscribe, sideways.matches, () => false);
}

/**
 * The phone's lists. `toggle` is null on a phone on its side: they stand next
 * to the map there, whose size is up to the height, so folding would give it nothing.
 */
export function usePhoneLists(): { open: boolean; toggle: (() => void) | null } {
  const [open, toggle] = usePanel("lists");
  return useSideways() ? { open: true, toggle: null } : { open, toggle };
}
