"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { FOLDS_KEY, parseFolds, withFold, type Folds } from "@/lib/clips/folds";

const listeners = new Set<() => void>();
/** Where the browser refuses to store (private mode), the choice lasts as long as the page. */
let unsaved: string | null = null;

const read = () => {
  if (unsaved != null) return unsaved;
  try {
    return localStorage.getItem(FOLDS_KEY);
  } catch {
    return null;
  }
};
const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
};

/** The viewer's folded and unfolded matches, remembered in this browser. */
export function useFolds(): [Folds, (matchId: string, open: boolean) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const folds = useMemo(() => parseFolds(raw), [raw]);
  const fold = useCallback((matchId: string, open: boolean) => {
    const next = withFold(parseFolds(read()), matchId, open);
    try {
      localStorage.setItem(FOLDS_KEY, next);
    } catch {
      unsaved = next;
    }
    for (const l of listeners) l();
  }, []);
  return [folds, fold];
}
