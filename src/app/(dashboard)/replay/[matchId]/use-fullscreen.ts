"use client";

import { useSyncExternalStore } from "react";

// The whole document, not the replay's element: menus and toasts are rendered in <body>.
export function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}

const subscribe = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

/** Null where the browser can't (iPhone). */
export function useFullscreen(): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => (document.fullscreenEnabled ? document.fullscreenElement !== null : null),
    () => null
  );
}
