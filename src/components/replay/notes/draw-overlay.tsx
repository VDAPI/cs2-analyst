"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { useReplayScreen } from "@/app/(dashboard)/replay/[matchId]/replay-context";
import { usePanel, usePhoneLists, useWide } from "@/app/(dashboard)/replay/[matchId]/use-panels";
import type { Circle } from "@/lib/canvas/spread";
import { cn } from "@/lib/utils/cn";
import { playersAt } from "@/lib/replay/frames";
import { noteShapes, type ReplayNote } from "@/lib/replay/notes";
import { useReplayPlayer } from "@/stores/replay-player";
import { useClipOpen } from "../clip/clip-store";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import { shapeCovers } from "./draw-shapes";
import { useNotes } from "./notes-store";
import { useCurrentNote } from "./notes-provider";
import { boxCovers, quietSpot, type Side, type Top } from "./quiet-side";
import { useNotesLayer } from "./use-notes-layer";
import { loadDrawTools } from "./use-pencil";

const DrawTools = dynamic(() => loadDrawTools().then((m) => m.DrawTools), { ssr: false });

/** Over the map: the notes themselves, the tools while drawing, and the sentence when the list is out of sight. */
export function DrawOverlay() {
  const frame = useRef<HTMLDivElement>(null);
  const drawing = useNotes((s) => s.drawing);
  useNotesLayer();
  return (
    <div ref={frame} className={cn("pointer-events-none absolute inset-0", drawing && "shadow-[inset_0_0_0_2px_var(--border-active)]")}>
      {drawing ? <DrawTools frame={frame} /> : <Caption />}
    </div>
  );
}

const PLACE: Record<Side, string> = {
  center: "items-end justify-center",
  left: "items-end justify-start",
  right: "items-end justify-end",
  top: "items-start justify-center",
  "top-left": "items-start justify-start",
  "top-right": "items-start justify-end",
};

function Caption() {
  const note = useCurrentNote();
  const listOpen = useNotes((s) => s.listOpen);
  const wide = useWide();
  const cutting = useClipOpen();
  if (!note?.text || listOpen || wide === null) return null;
  // The clip panel stands where the phone's sentence would go.
  return wide || cutting ? <CaptionOnMap key={note.id} note={note} /> : <CaptionUnderMap key={note.id} note={note} />;
}

/** Lines of the phone's sentence that fit in the height of the tab row. */
const TAB_LINES = 2;
const LINE_PX = 18;

/**
 * Phone: the sentence lies over the tab row, right under the map (on its side:
 * next to it), so it hides no player and nothing moves. A long one takes the
 * first row of the list too, whole. A tap opens it on the list, and brings the
 * tabs back.
 */
function CaptionUnderMap({ note }: { note: ReplayNote }) {
  const { setPhoneTab } = useReplayScreen();
  const { open, toggle } = usePhoneLists();
  const [lists, setLists] = useState<Element | null>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(false);

  // The column of the lists: wherever the layout puts it, the sentence is there.
  useEffect(() => setLists(document.querySelector("[role=tablist]")?.parentElement?.closest("[data-orientation]")?.parentElement ?? null), []);

  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    const measure = () => setLong(el.offsetHeight > TAB_LINES * LINE_PX);
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();
    return () => watch.disconnect();
  }, [lists]);

  if (!lists) return null;
  return createPortal(
    <div className="relative z-10 order-first h-0 shrink-0">
      <button
        type="button"
        onClick={() => {
          setPhoneTab("notes");
          if (!open) toggle?.();
        }}
        className={cn(
          "absolute inset-x-0 flex min-h-11 items-center border-l-[3px] border-[var(--accent-2)] bg-[var(--surface-2)] py-1 pl-[13px] pr-3 text-left text-[13px] leading-[18px] text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none",
          // Folded lists leave only their tabs under the map: a long one goes up.
          open ? "top-0" : "-bottom-11",
          open && long && "min-h-[88px]"
        )}
      >
        <span ref={text} className="line-clamp-4 animate-fade-in [overflow-wrap:anywhere]">
          {note.text}
        </span>
      </button>
    </div>,
    lists
  );
}

/** Room for the zoom buttons in the map's top right corner. */
const BUTTONS = 56;

/** The sentence's widths: long lines, or a smaller block where those would hide a player. Each holds a whole new note (MAX_NEW_TEXT). */
const SHAPES = [
  { box: "max-w-[min(98%,560px)]", lines: "line-clamp-3" },
  { box: "max-w-[min(98%,440px)]", lines: "line-clamp-4" },
  { box: "max-w-[min(98%,320px)]", lines: "line-clamp-5" },
] as const;
/** The frame has the padding: a clamped line would show in it. */
const captionBox =
  "rounded-r-md border-l-[3px] border-[var(--accent-2)] bg-[var(--surface-1)]/95 px-2 py-0.5 text-left text-[13px] leading-5 text-[var(--text-primary)] [overflow-wrap:anywhere] lg:px-3 lg:py-1 lg:text-[15px]";

/** Brings the "Notatki" tab next to the map to the front, unfolding its panel first. */
function useOpenList(): () => void {
  const [open, unfold] = usePanel("right");
  return () => {
    if (!open) unfold();
    let tries = 10;
    const pick = () => {
      // The tabs open on focus, and that is where the keyboard goes on from.
      const tab = document.querySelector<HTMLElement>("[role=tab][id$=-trigger-notes]");
      if (tab) tab.focus();
      else if (tries-- > 0) requestAnimationFrame(pick);
    };
    pick();
  };
}

/**
 * Wide screen: over the map's edge, so the map is as big in a round with notes
 * as in any other. In the middle of the bottom, or where it hides fewer players
 * of the note's moment and less of its drawing. A click opens the list.
 */
function CaptionOnMap({ note }: { note: ReplayNote }) {
  const { playlist } = useReplayScreen();
  const openList = useOpenList();
  /** The clip panel lies over the list. */
  const cutting = useClipOpen();
  const stage = useStage();
  const frame = useRef<HTMLDivElement>(null);
  const boxes = useRef<(HTMLElement | null)[]>([]);
  const [spot, setSpot] = useState<{ side: Side; box: number } | null>(null);

  const layer = useMemo<StageLayer>(() => {
    let a = 0;
    let e = 0;
    let f = 0;
    let covers: Circle[] = [];
    return {
      covers: () => covers,
      draw: ({ ctx, project, ui }) => {
        const m = ctx.getTransform();
        const map = frame.current;
        // Only when the camera or the map's size changed.
        if (!map || (m.a === a && m.e === e && m.f === f)) return;
        ({ a, e, f } = m);
        /** Stage units → CSS pixels of the part the sentence may take. */
        const css = (x: number, y: number) => ({ x: (x + e / a) / ui - map.offsetLeft, y: (y + f / a) / ui - map.offsetTop });
        const round = useReplayPlayer.getState().round;
        // The last sample may still have a player killed just before it alive.
        const fallen = new Set((round?.kills ?? []).filter((k) => k.tick <= note.tick).map((k) => k.victimSteamId));
        const players = playersAt(round?.frames ?? [], note.tick)
          .filter((p) => p.isAlive && !fallen.has(p.steamId))
          .map((p) => {
            const at = project(p.x, p.y, p.z);
            return css(at.x, at.y);
          });
        const drawing = noteShapes(note).map((s) => shapeCovers([s], project, ui).map((c) => ({ ...css(c.x, c.y), r: c.r / ui })));
        const area = { w: map.clientWidth, h: map.clientHeight };
        const sizes = boxes.current.flatMap((el) => (el ? [{ w: el.offsetWidth, h: el.offsetHeight }] : []));
        // On touch there is one button, and only once the map is zoomed.
        const clear = stage.getView().zoom <= 1.01 && window.matchMedia("(pointer: coarse)").matches;
        const next = quietSpot(players, area, sizes, (size) => {
          if (playlist) return [];
          const tops = (["top", "top-left"] as Top[]).filter((t) => clear || (area.w - size.w) / (t === "top" ? 2 : 1) > BUTTONS);
          return clear ? [...tops, "top-right"] : tops;
        }, drawing);
        covers = boxCovers(next.side, area, sizes[next.box]).map((c) => ({ x: (c.x + map.offsetLeft) * ui - e / a, y: (c.y + map.offsetTop) * ui - f / a, r: c.r * ui }));
        // Never a React update, nor another frame, in the middle of a frame.
        queueMicrotask(() => {
          setSpot(next);
          stage.invalidate();
        });
      },
    };
  }, [note, playlist, stage]);
  useStageLayer("caption", layer);

  return (
    <div
      ref={frame}
      className={cn(
        // Above the live session's strip when there is one.
        "absolute inset-1.5 flex [[data-live-strip=all]~div_&]:bottom-16 lg:[[data-live-strip=wide]~div_&]:bottom-16",
        PLACE[spot?.side ?? "center"]
      )}
    >
      {SHAPES.map(({ box, lines }, i) => {
        const shown = spot?.box === i;
        // All are laid out, to know their size; one shows.
        const props = { ref: (el: HTMLElement | null) => void (boxes.current[i] = el), className: cn(captionBox, box, shown ? "animate-fade-in" : "invisible absolute") };
        const text = <span className={lines}>{note.text}</span>;
        return shown && !cutting ? (
          <button key={box} type="button" onClick={openList} {...props} className={cn(props.className, "pointer-events-auto transition-colors hover:bg-[var(--surface-3)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none")}>
            {text}
          </button>
        ) : (
          <div key={box} aria-hidden={!shown || undefined} {...props}>
            {text}
          </div>
        );
      })}
    </div>
  );
}
