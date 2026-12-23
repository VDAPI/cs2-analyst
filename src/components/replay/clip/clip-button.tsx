"use client";

import { useCallback, useEffect } from "react";
import { Scissors } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { useNotesApi } from "../notes/notes-store";
import { useClipOpen, useClipStore } from "./clip-store";

const TYPING = "input, textarea, select, [contenteditable], [role=dialog], [role=menu]";

/** "Klip" in the bottom bar: takes the last 10 seconds. Key C; Esc closes. */
export function ClipButton() {
  const t = useT();
  const notes = useNotesApi();
  const open = useClipOpen();
  const ready = useReplayPlayer((s) => s.status === "ready" && (s.round?.frames.length ?? 0) > 1);

  const recording = useClipStore((s) => s.recording);

  const toggle = useCallback(() => {
    const clip = useClipStore.getState();
    if (clip.recording) return;
    if (clip.range) return clip.close();
    // Whatever was drawn waits, and is on the film.
    notes.getState().stopDrawing();
    clip.open();
  }, [notes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest(TYPING)) return;
      const clip = useClipStore.getState();
      if (e.key === "Escape") {
        // The pencil goes first; a file being recorded is stopped by its own button.
        if (!clip.range || clip.recording || notes.getState().drawing) return;
        clip.close();
      } else if (e.key.toLowerCase() === "c" && !e.repeat && !e.shiftKey) {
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
  }, [notes, toggle]);

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={recording || (!ready && !open)}
      aria-pressed={open}
      aria-label={t("replay2d.clips.title")}
      aria-keyshortcuts="C"
      title={`${t("replay2d.clips.button")} (C)`}
      className={cn(
        "flex h-10 min-w-10 max-lg:h-11 shrink-0 items-center justify-center gap-2 rounded-lg border text-sm font-semibold transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40 lg:px-3",
        open
          ? "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
      )}
    >
      <Scissors className="h-5 w-5" aria-hidden />
      <span className="max-lg:hidden">{t("replay2d.clips.title")}</span>
    </button>
  );
}
