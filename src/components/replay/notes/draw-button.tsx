"use client";

import { useEffect } from "react";
import { Pencil } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useLiveFollowing } from "../live/live";
import { sketchEmpty, useNotes, useNotesApi } from "./notes-store";

const TYPING = "input, textarea, select, [contenteditable], [role=dialog], [role=menu]";

/** The pencil in the bottom bar. Key D; Esc puts the tools away, Ctrl+Z takes back the last shape. */
export function DrawButton() {
  const t = useT();
  const toast = useToast();
  const store = useNotesApi();
  const canWrite = useNotes((s) => s.canWrite);
  const drawing = useNotes((s) => s.drawing);
  const waiting = useNotes((s) => (!s.drawing && s.sketch && !sketchEmpty(s.sketch) ? s.sketch.round : null));
  /** The leader moves everyone's replay: no pausing to draw. */
  const following = useLiveFollowing();

  const toggle = () => {
    const { startDrawing, stopDrawing } = store.getState();
    if (drawing) return stopDrawing();
    if (waiting != null) toast({ title: t("replay2d.draw.waiting", { round: waiting }), variant: "info", duration: 2500 });
    startDrawing();
  };

  useEffect(() => {
    if (!canWrite || following) return;
    const onKey = (e: KeyboardEvent) => {
      const s = store.getState();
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
        if (s.drawing) s.stopDrawing();
        else s.startDrawing();
      } else {
        return;
      }
      // Before the player's own keys (it would deselect on Esc).
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [store, canWrite, following]);

  if (!canWrite) return null;
  const label = t(drawing ? "replay2d.draw.stop" : "replay2d.draw.draw");
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={following}
      aria-pressed={drawing}
      aria-label={label}
      aria-keyshortcuts="D"
      title={`${label} (D)`}
      className={cn(
        "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40",
        drawing
          ? "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
      )}
    >
      <Pencil className="h-5 w-5" aria-hidden />
      {waiting != null && <span aria-hidden className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--accent-2)] bg-[var(--surface-1)]" />}
    </button>
  );
}
