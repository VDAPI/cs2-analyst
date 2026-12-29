"use client";

import { useCallback, useEffect } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useNotes, useNotesApi } from "./notes-store";
import { preloadDrawTools, usePencil } from "./use-pencil";

const TYPING = "input, textarea, select, [contenteditable], [role=dialog], [role=menu]";

/** The pencil in the bottom bar. Key D; Esc puts the tools away, Ctrl+Z takes back the last shape. */
export function DrawButton() {
  const t = useT();
  const pencil = usePencil();
  const store = useNotesApi();
  const canWrite = useNotes((s) => s.canWrite);
  const drawing = useNotes((s) => s.drawing);

  const toggle = useCallback(() => {
    const { drawing: on, startDrawing, stopDrawing } = store.getState();
    if (on) stopDrawing();
    else pencil(startDrawing);
  }, [store, pencil]);

  useEffect(() => {
    if (!canWrite) return;
    const onKey = (e: KeyboardEvent) => {
      const s = store.getState();
      // An open menu closes first.
      if (e.key === "Escape" && document.querySelector("[data-menu-open]")) return;
      const typing = e.target instanceof HTMLElement && e.target.closest(TYPING) !== null;
      if (e.key === "Escape" && s.drawing) {
        // First out of the text field, then out of drawing.
        if (typing) (e.target as HTMLElement).blur();
        else s.stopDrawing();
      } else if (typing || e.altKey) {
        return;
      } else if (e.ctrlKey || e.metaKey) {
        if (!s.drawing || e.key.toLowerCase() !== "z") return;
        s.undo();
      } else if (e.key.toLowerCase() === "d" && !e.repeat) {
        toggle();
      } else {
        return;
      }
      // Before the player's own keys (it would deselect on Esc).
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [store, canWrite, toggle]);

  if (!canWrite) return null;
  const label = t(drawing ? "replay2d.draw.stop" : "replay2d.draw.draw");
  return (
    <button
      type="button"
      onClick={toggle}
      onPointerEnter={preloadDrawTools}
      onFocus={preloadDrawTools}
      aria-pressed={drawing}
      aria-label={label}
      aria-keyshortcuts="D"
      title={`${label} (D)`}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border max-lg:h-11 transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40",
        drawing
          ? "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
      )}
    >
      <Pencil className="h-5 w-5" aria-hidden />
    </button>
  );
}
