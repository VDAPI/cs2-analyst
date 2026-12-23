"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Asks before unsaved work is lost: closing or reloading the tab, a link
 * anywhere on the page, and the browser's back button. Returns the same
 * question for the caller's own controls.
 */
export function useLeaveGuard(dirty: boolean, message: string): () => boolean {
  const allowed = useRef(false);
  const ask = useCallback(() => window.confirm(message), [message]);

  useEffect(() => {
    if (!dirty) return;
    allowed.current = false;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!allowed.current) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link || link.getAttribute("target") === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      if (ask()) {
        allowed.current = true;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    // Back: a copy of this entry on top of the history catches the first step.
    const url = window.location.href;
    window.history.pushState(window.history.state, "", url);
    const onBack = () => {
      if (allowed.current) return;
      if (ask()) {
        allowed.current = true;
        window.history.back();
      } else window.history.pushState(window.history.state, "", url);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack);
    };
  }, [dirty, ask]);

  return ask;
}
