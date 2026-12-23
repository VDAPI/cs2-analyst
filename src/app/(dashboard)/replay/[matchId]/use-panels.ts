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

const WIDE = "(min-width: 1024px)";
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Side panels fit; below that the lists are tabs under the map. Null before the first paint in the browser. */
export function useWide(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribeWide, () => window.matchMedia(WIDE).matches, () => null);
}
