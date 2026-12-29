"use client";

import { useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from "react";
import { Loader2, MapPin, MoveUpRight, Trash2, Undo2 } from "lucide-react";
import { useSideways } from "@/app/(dashboard)/replay/[matchId]/use-panels";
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
/** From this height on the place under the map takes three rows: tools, the sentence, buttons. */
const SHEET_PX = 172;
/** A little short of it, the map gives up the rest. */
const LEND_PX = 32;
/** The field says how many characters are left from here on. */
const LAST_CHARS = 20;
/** About three lines of the phone's field with the button beside it. */
const WIDE_FROM = 60;
/** So many characters have to go before a long sentence returns to the row of the tools: at the very edge it would jump to and fro. */
const BACK = 5;
/** On a map narrower than this the tools and a usable field don't fit in one row. */
const NARROW_PX = 760;
/** Top of the bottom bar, from the bottom of the window (the bar itself says how tall it is). */
const BAR = "var(--bottom-nav-height, 0px)";

interface Dock {
  top: number;
  /** End of the map, when the lists lie under it: the tools take their place. */
  under: number | null;
  /** Left edge of the column next to the map, on a phone on its side. */
  left: number;
  sheet: boolean;
}

/**
 * Where the tools go so the map stays in view. Wide: a strip along the bottom
 * of the map, which gives that strip up. Phone: right under the map, in place
 * of the lists (lists folded: the map gives up the strip). Phone on its side: in
 * the column of the lists, next to the map.
 * With the on-screen keyboard up, just above the keyboard.
 * The strip the map gives up is as high as the tools with one line of text. On a
 * wide screen a longer sentence gets a row of its own and the map gives up that
 * too, once; elsewhere it grows over the map, which doesn't move.
 */
function useDock(frame: RefObject<HTMLDivElement | null>, dock: RefObject<HTMLDivElement | null>, field: RefObject<HTMLTextAreaElement | null>) {
  const stage = useStage();
  const sideways = useSideways();
  const [at, setAt] = useState<Dock | null>(null);
  /** Width of the map: the sentence wraps with it. */
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = dock.current;
    const map = frame.current;
    if (!el || !map) return;
    const wide = window.matchMedia(WIDE);
    let kept = { width: 0, px: 0 };
    const oneLine = () => {
      const text = field.current;
      const px = el.offsetHeight - (text && !text.dataset.row ? text.offsetHeight - parseFloat(getComputedStyle(text).lineHeight) : 0);
      // The keyboard hides a row of the tools: the map waits for it.
      kept = { width: map.clientWidth, px: kept.width === map.clientWidth ? Math.max(kept.px, px) : px };
      return kept.px;
    };
    const place = () => {
      setWidth(map.clientWidth);
      if (wide.matches) {
        setAt(null);
        stage.reserveBottom(oneLine() + 16);
        return;
      }
      const area = map.getBoundingClientRect();
      if (sideways) {
        const next: Dock = { top: 0, under: 0, left: Math.round(area.right), sheet: true };
        setAt((was) => (was && was.top === 0 && was.left === next.left ? was : next));
        stage.reserveBottom(0);
        return;
      }
      const height = el.offsetHeight;
      const below = window.innerWidth < window.innerHeight && area.height < window.innerHeight * LISTS_BELOW;
      const vv = window.visualViewport;
      const visibleEnd = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-nav-height")) || 0;
      const short = SHEET_PX - (window.innerHeight - bar - area.bottom);
      const lent = below && short > 0 && short <= LEND_PX ? Math.ceil(short) : 0;
      stage.reserveBottom(below ? lent : oneLine());
      const end = area.bottom - lent;
      const next: Dock = {
        top: Math.round(Math.min(below ? end : area.bottom - height, visibleEnd - height)),
        under: below ? Math.round(end) : null,
        left: 0,
        sheet: below && short - lent <= 0,
      };
      setAt((was) => (was && was.top === next.top && was.left === next.left && was.under === next.under && was.sheet === next.sheet ? was : next));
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
  }, [stage, frame, dock, field, sideways]);

  return { at, width };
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
  const { at, width } = useDock(frame, dock, field);
  const docked = at != null;
  const narrow = !docked && width < NARROW_PX;
  /** On a phone the field gets the whole row while the keyboard is up. */
  const onlyField = docked && typing;
  const sheet = docked && at.sheet && !typing;
  /** Under the map a long sentence takes the whole width, the button goes below it. */
  const below = onlyField && at.under != null && at.left === 0 && text.length > WIDE_FROM;
  /** Wide: length at which the sentence outgrew the field. It gets a row of its own above the tools; a narrow map has it there from the start. */
  const [longAt, setLongAt] = useState<number | null>(null);
  const long = longAt !== null && !docked;
  const row = long || narrow;
  const left = maxText - text.length;
  const { setTool, setColor, setText, undo, clear } = store.getState();
  useDrawLayer();

  // One line that grows with the sentence, up to five, then it scrolls by whole lines.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "";
    const more = el.scrollHeight - el.clientHeight;
    if (longAt !== null && (docked || text.length < longAt - BACK)) return setLongAt(null);
    if (more > 0 && !docked && longAt === null) return setLongAt(text.length);
    if (more > 0) el.style.height = `${el.offsetHeight + more}px`;
  }, [text, onlyField, docked, sheet, below, width, longAt]);

  /** Says who will read it. */
  const noteFor = t(forTeam ? "replay2d.draw.noteForTeam" : "replay2d.draw.noteForYou");

  async function save() {
    const ok = await store.getState().save();
    // A saved note is on the map, the timeline and the list: only a failure needs words.
    if (!ok) toast({ title: t("replay2d.draw.saveFailed"), variant: "error" });
  }

  return (
    <>
      {at?.under != null && (
        // Nothing of the lists shows from under the tools, not even half a row.
        <div className="pointer-events-auto fixed right-0 z-40 bg-[var(--surface-2)]" style={{ top: at.under, left: at.left, bottom: BAR }} />
      )}
      <div
        ref={dock}
        role="group"
        aria-label={t("replay2d.draw.tools")}
        style={at ? { top: (sheet && at.under) || at.top, left: at.left } : undefined}
        className={cn(
          "pointer-events-auto flex flex-wrap items-end gap-x-2 gap-y-1 border-[var(--border-hover)] bg-[var(--surface-2)] p-1.5",
          docked ? "fixed right-0 z-50 border-t px-2" : "absolute inset-x-2 bottom-2 rounded-xl border",
          docked && at.under == null && "border-b",
          sheet && "gap-y-2 py-2"
        )}
      >
        <div className={cn("flex items-center gap-1", onlyField && "hidden", sheet && "w-full justify-between")}>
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
          className={cn(row ? "contents" : "flex min-w-0 flex-[1_1_320px] items-end gap-1", (sheet || below) && "flex-wrap gap-y-2")}
          onSubmit={(e) => {
            e.preventDefault();
            if (!empty && !saving) void save();
          }}
        >
          <div className={cn("flex", onlyField && "hidden", sheet && "order-1 gap-1")}>
            <button type="button" className={button} onClick={undo} disabled={!canUndo} aria-label={t("replay2d.draw.undo")} title={`${t("replay2d.draw.undo")} (Ctrl+Z)`}>
              <Undo2 className="h-5 w-5" aria-hidden />
            </button>
            <button type="button" className={button} onClick={clear} disabled={!hasShapes} aria-label={t("replay2d.draw.clear")} title={t("replay2d.draw.clear")}>
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <label
            className={cn(
              "flex min-w-0 flex-1 cursor-text rounded-lg border border-[var(--border-hover)] bg-[var(--surface-3)] px-3 py-[7px] focus-within:border-[var(--accent)] pointer-coarse:py-[9px] lg:py-[9px] lg:pointer-coarse:py-[11px]",
              (sheet || below) && "basis-full",
              row && "-order-1 basis-full"
            )}
          >
            <textarea
              ref={field}
              data-row={row || undefined}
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
              readOnly={saving}
              placeholder={docked && !typing && !sheet ? t("replay2d.draw.note") : noteFor}
              aria-label={noteFor}
              enterKeyHint="done"
              autoComplete="off"
              className={cn(
                // Whole lines only: the frame around it has the padding.
                "block h-6 max-h-[120px] w-full resize-none overflow-y-auto bg-transparent text-base leading-6 text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus-visible:shadow-none lg:h-5 lg:max-h-20 lg:text-sm lg:leading-5",
                // Low phone, all tools in sight: the timeline stays in sight too.
                docked && !typing && !sheet && "max-h-12",
                // Two lines at once, so the map gives up the space only once.
                long && "lg:h-10"
              )}
            />
            {left <= LAST_CHARS && (
              <span aria-live={left === LAST_CHARS || left <= 0 ? "polite" : "off"} className={cn("ml-2 shrink-0 self-end font-mono text-xs leading-6 lg:leading-5", left > 0 ? "text-[var(--text-secondary)]" : "font-semibold text-[var(--warning)]")}>
                {left}
              </span>
            )}
          </label>
          <Button type="submit" variant="cta" className={cn("ml-1 h-10 shrink-0 pointer-coarse:h-11", sheet && "order-2 ml-auto px-8", (row || below) && "ml-auto", below && "px-8")} disabled={empty || saving} onPointerDown={(e) => e.preventDefault()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t("replay2d.draw.save")}
          </Button>
        </form>
      </div>
    </>
  );
}
