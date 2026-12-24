"use client";

import { useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from "react";
import { Loader2, MapPin, MoveUpRight, Trash2, Undo2 } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { MAX_NEW_TEXT, NOTE_COLORS, type NoteColor } from "@/lib/replay/notes";
import type { DrawTool } from "@/lib/replay/sketch";
import { cn } from "@/lib/utils/cn";
import { useStage } from "../stage/stage-context";
import { sketchEmpty, useNotes, useNotesApi } from "./notes-store";
import { useDrawLayer } from "./use-draw-layer";

/** A scribble: the pencil already means "draw" in the bottom bar. */
function Squiggle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 17c3-9 6-12 8-10s-5 9-2.5 10.5S14 9 16.5 10s-2 6 .5 7 3-1 4-2" />
    </svg>
  );
}

const TOOLS: Array<{ id: DrawTool; icon: ComponentType<{ className?: string }> }> = [
  { id: "arrow", icon: MoveUpRight },
  { id: "pen", icon: Squiggle },
  { id: "pin", icon: MapPin },
];
const SWATCH: Record<NoteColor, string> = {
  lime: "bg-[var(--accent-2)]",
  ct: "bg-[var(--ct-blue)]",
  t: "bg-[var(--t-gold)]",
  red: "bg-[var(--mistake)]",
};

const button =
  "flex h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35";
const pressed = "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]";

/** Side panels fit next to the map from here (same line as the player's layout). */
const WIDE = "(min-width: 1024px)";

/** A map lower than this share of the window has the lists under it, not the bottom bar. */
const LISTS_BELOW = 0.55;

/**
 * Where the tools go so the map stays in view. Wide: a strip along the bottom
 * of the map, which gives that strip up. Phone: right under the map, over the
 * lists (lists folded or the phone on its side: the map gives up the strip).
 * With the on-screen keyboard up, just above the keyboard.
 */
function useDock(frame: RefObject<HTMLDivElement | null>, dock: RefObject<HTMLDivElement | null>) {
  const stage = useStage();
  const [top, setTop] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = dock.current;
    const map = frame.current;
    if (!el || !map) return;
    const wide = window.matchMedia(WIDE);
    const place = () => {
      if (wide.matches) {
        setTop(null);
        stage.reserveBottom(el.offsetHeight + 16);
        return;
      }
      const area = map.getBoundingClientRect();
      const height = el.offsetHeight;
      const below = window.innerWidth < window.innerHeight && area.height < window.innerHeight * LISTS_BELOW;
      stage.reserveBottom(below ? 0 : height);
      const vv = window.visualViewport;
      const visibleEnd = vv ? vv.offsetTop + vv.height : window.innerHeight;
      setTop(Math.round(Math.min(below ? area.bottom : area.bottom - height, visibleEnd - height)));
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(el);
    resize.observe(map);
    wide.addEventListener("change", place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      resize.disconnect();
      wide.removeEventListener("change", place);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      stage.reserveBottom(0);
    };
  }, [stage, frame, dock]);

  return top;
}

export function DrawTools({ frame }: { frame: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const toast = useToast();
  const store = useNotesApi();
  const tool = useNotes((s) => s.tool);
  const color = useNotes((s) => s.color);
  const forTeam = useNotes((s) => s.forTeam);
  const text = useNotes((s) => s.sketch?.text ?? "");
  const maxText = useNotes((s) => s.sketch?.maxText ?? MAX_NEW_TEXT);
  const canUndo = useNotes((s) => (s.sketch?.past.length ?? 0) > 0);
  const hasShapes = useNotes((s) => (s.sketch?.shapes.length ?? 0) > 0);
  const empty = useNotes((s) => sketchEmpty(s.sketch));
  const saving = useNotes((s) => s.saving);
  const [typing, setTyping] = useState(false);
  const dock = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const top = useDock(frame, dock);
  const docked = top != null;
  /** On a phone the field gets the whole row while the keyboard is up. */
  const onlyField = docked && typing;
  const { setTool, setColor, setText, undo, clear } = store.getState();
  useDrawLayer();

  // One line that grows with the sentence, up to three (four short ones next to the tools), then it scrolls.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "";
    const more = el.scrollHeight - el.clientHeight;
    if (more > 0) el.style.height = `${el.offsetHeight + more}px`;
  }, [text, onlyField, docked]);

  /** Says who will read it. */
  const noteFor = t(forTeam ? "replay2d.draw.noteForTeam" : "replay2d.draw.noteForYou");

  async function save() {
    const ok = await store.getState().save();
    // A saved note is on the map, the timeline and the list: only a failure needs words.
    if (!ok) toast({ title: t("replay2d.draw.saveFailed"), variant: "error" });
  }

  return (
    <div
      ref={dock}
      role="group"
      aria-label={t("replay2d.draw.tools")}
      style={docked ? { top } : undefined}
      className={cn(
        "pointer-events-auto flex flex-wrap items-end gap-x-2 gap-y-1 border-[var(--border-hover)] bg-[var(--surface-2)] p-1.5",
        docked ? "fixed inset-x-0 z-50 border-y px-2" : "absolute inset-x-2 bottom-2 rounded-xl border"
      )}
    >
      <div className={cn("flex items-center gap-1", onlyField && "hidden")}>
        {TOOLS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTool(id)}
            aria-pressed={tool === id}
            aria-label={t(`replay2d.draw.${id}`)}
            title={t(`replay2d.draw.${id}`)}
            className={cn(button, tool === id && pressed)}
          >
            <Icon className="h-5 w-5" aria-hidden />
          </button>
        ))}
        <span aria-hidden className="mx-0.5 h-6 w-px bg-[var(--border-hover)]" />
        <div role="group" aria-label={t("replay2d.draw.colors")} className="flex">
          {NOTE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-pressed={color === c}
              aria-label={t(`replay2d.draw.${c}`)}
              title={t(`replay2d.draw.${c}`)}
              className={cn(button, "hover:bg-transparent")}
            >
              <span
                className={cn(
                  "h-5 w-5 rounded-full transition-shadow",
                  SWATCH[c],
                  color === c && "shadow-[0_0_0_2px_var(--surface-2),0_0_0_4px_var(--text-primary)]"
                )}
              />
            </button>
          ))}
        </div>
      </div>

      <form
        ref={form}
        className="flex min-w-0 flex-[1_1_320px] items-end gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!empty && !saving) void save();
        }}
      >
        <div className={cn("flex", onlyField && "hidden")}>
          <button type="button" className={button} onClick={undo} disabled={!canUndo} aria-label={t("replay2d.draw.undo")} title={`${t("replay2d.draw.undo")} (Ctrl+Z)`}>
            <Undo2 className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" className={button} onClick={clear} disabled={!hasShapes} aria-label={t("replay2d.draw.clear")} title={t("replay2d.draw.clear")}>
            <Trash2 className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <textarea
          ref={field}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // A note is one sentence: Enter saves it.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            form.current?.requestSubmit();
          }}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          maxLength={maxText}
          placeholder={docked && !typing ? t("replay2d.draw.note") : noteFor}
          aria-label={noteFor}
          enterKeyHint="done"
          autoComplete="off"
          className="h-10 max-h-[90px] lg:max-h-[98px] min-w-0 flex-1 resize-none pointer-coarse:h-11 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-3)] px-3 py-[7px] text-base leading-6 pointer-coarse:py-[9px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none lg:py-[9px] lg:text-sm lg:leading-5"
        />
        <Button type="submit" variant="cta" className="ml-1 h-10 shrink-0 pointer-coarse:h-11" disabled={empty || saving} onPointerDown={(e) => e.preventDefault()}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {t("replay2d.draw.save")}
        </Button>
      </form>
    </div>
  );
}
