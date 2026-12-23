"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Asks before unsaved work is lost: closing or reloading the tab (the
 * browser's own question), a link anywhere on the page, and the back button.
 * `ask` shows the question and calls back on "yes". Returns the same guard for
 * the caller's own controls.
 */
export function useLeaveGuard(dirty: boolean, ask: (leave: () => void) => void): (action: () => void) => void {
  const allowed = useRef(false);
  const question = useRef(ask);
  useEffect(() => {
    question.current = ask;
  });

  useEffect(() => {
    if (!dirty) return;
    allowed.current = false;
    const leave = (how: () => void) =>
      question.current(() => {
        allowed.current = true;
        how();
      });
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!allowed.current) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (allowed.current || !link || link.getAttribute("target") === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      leave(() => link.click());
    };
    // Back: a copy of this entry on top of the history catches the first step.
    const url = window.location.href;
    const stay = () => window.history.pushState(window.history.state, "", url);
    stay();
    const onBack = () => {
      if (allowed.current) return;
      stay();
      leave(() => window.history.go(-2));
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack);
    };
  }, [dirty]);

  return useCallback((action) => (dirty ? question.current(action) : action()), [dirty]);
}
