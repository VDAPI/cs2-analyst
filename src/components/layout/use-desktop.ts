"use client";

import { useSyncExternalStore } from "react";

/** Same width as Tailwind's `lg:`, where the sidebar replaces the top bar. */
const QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether the sidebar is on screen; `null` on the server. For parts that must
 * exist once (the bell polls), where hiding a second copy with CSS isn't enough.
 */
export function useDesktop(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, () => window.matchMedia(QUERY).matches, () => null);
}
