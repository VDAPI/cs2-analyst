"use client";

import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode,
} from "react";
import type { FindingView } from "@/lib/findings/view";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { aliveAt, buildRoundState, lastKillIndex, type RoundState } from "@/lib/replay/round-state";
import { TICK_RATE } from "@/lib/replay/types";
import { playhead, useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { KillSummary } from "./kill-text";
import { deathGroups, hitDeath, LINES_HEIGHT, TIMELINE_HEIGHT, timeScale, type DeathMark, type TimeScale } from "./layout";
import { TimeScaleContext } from "./scale-context";
import { Deaths, KillLink, Lines, Ruler } from "./timeline-picture";
import { TimelineTip } from "./timeline-tip";

export interface RoundTimelineProps {
  /** Our players: only their mistakes get a "!". Empty = no marks. */
  ownSteamIds: string[];
  /** A "!" was clicked. The timeline doesn't seek by itself then. */
  onFinding: (f: FindingView) => void;
  /** Phone layout: fewer clock labels, the last kill always linked to its killer. */
  compact?: boolean;
  /** Drawn over the lines in the same coordinates, see scale-context.ts. */
  children?: ReactNode;
}

/** Arrow keys on the focused timeline, same step as the player's own shortcuts. */
const STEP_S = 5;
const PAGE_S = 15;
const FRESH_KILL_S = 3;
/** A shorter pointer move is still a click. */
const DRAG_PX = 5;

/** The round as two bundles of lines, one per living player (os C "Stan 5v5"). Reads the replay-player store. */
export function RoundTimeline({ ownSteamIds, onFinding, compact = false, children }: RoundTimelineProps) {
  const round = useReplayPlayer((s) => s.round);
  const loading = useReplayPlayer((s) => s.status === "loading");
  const findings = useReplayPlayer((s) => s.findings);
  const [ref, width] = useWidth();

  const state = useMemo(
    () => round && buildRoundState(round, findings.filter((f) => f.roundNumber === round.number), ownSteamIds),
    [round, findings, ownSteamIds]
  );
  const scale = useMemo(() => (state ? timeScale(state.start, state.end, width) : null), [state, width]);

  return (
    <div
      ref={ref}
      className={`relative w-full select-none transition-opacity motion-reduce:transition-none ${loading ? "opacity-50" : ""}`}
      style={{ height: TIMELINE_HEIGHT }}
    >
      {round && state && scale && width > 0 && (
        <TimeScaleContext.Provider value={scale}>
          <Track round={round} state={state} scale={scale} compact={compact} onFinding={onFinding} />
          {children && <div className="pointer-events-none absolute inset-0 z-20">{children}</div>}
        </TimeScaleContext.Provider>
      )}
    </div>
  );
}

interface TrackProps {
  round: LoadedRound;
  state: RoundState;
  scale: TimeScale;
  compact: boolean;
  onFinding: (f: FindingView) => void;
}

function Track({ round, state, scale, compact, onFinding }: TrackProps) {
  const t = useT();
  const groups = useMemo(() => deathGroups(state, scale), [state, scale]);
  const marks = useMemo(() => groups.flatMap((g) => g.marks), [groups]);
  // Both change about once a second, not with every tick.
  const last = useReplayPlayer((s) => lastKillIndex(state.kills, s.tick));
  const clock = useReplayPlayer((s) => clockAt(round, s.tick));
  const now = useReplayPlayer.getState().tick;
  const alive = aliveAt(state, now);

  // Phones have no hover: the kill's line shows by itself, but only while it's news.
  const fresh = useReplayPlayer((s) => compact && last >= 0 && s.tick - (state.kills[last]?.tick ?? -Infinity) < FRESH_KILL_S * TICK_RATE);

  const [hover, setHover] = useState<{ x: number; mark: DeathMark | null } | null>(null);
  const hot = hover?.mark ?? (fresh ? (marks.find((m) => m.index === last) ?? null) : null);
  const pointer = usePointer(scale, {
    hit: useCallback((x, y, touch) => hitDeath(groups, x, y, touch), [groups]),
    pick: useCallback(
      (m: DeathMark) => {
        const finding = state.critical.get(m.kill.victimSteamId);
        if (finding) onFinding(finding);
        else useReplayPlayer.getState().seek(m.kill.tick);
      },
      [state, onFinding]
    ),
    setHover,
  });

  return (
    <>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("replay2d.timeline.position")}
        aria-valuemin={0}
        aria-valuemax={Math.round((state.end - state.start) / TICK_RATE)}
        aria-valuenow={Math.max(0, Math.round((Math.min(now, state.end) - state.start) / TICK_RATE))}
        aria-valuetext={`${clock}, CT ${alive.CT}, T ${alive.T}`}
        onKeyDown={onKeyDown}
        {...pointer}
        className="absolute inset-0 cursor-pointer touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--surface-1)]"
      >
        <Playhead scale={scale} state={state} hot={hot} />
        {state.plant && (
          <div className="absolute top-0 w-0.5 -translate-x-1/2 bg-[var(--t-gold)]" style={{ left: scale.tickToX(state.plant.tick), height: LINES_HEIGHT }} />
        )}
        {hover && !hover.mark && (
          <div className="absolute top-0 w-px bg-[var(--text-secondary)] opacity-60" style={{ left: hover.x, height: LINES_HEIGHT }} />
        )}
        {hot && <KillLink state={state} scale={scale} groups={groups} hot={hot} />}
        <div className="absolute inset-0 z-[4]">
          <Deaths state={state} groups={groups} shown={hover?.mark?.index ?? last} />
        </div>
        <Ruler state={state} scale={scale} compact={compact} />
      </div>
      {hover && (
        <TimelineTip x={hover.mark?.x ?? hover.x}>
          {hover.mark ? (
            <KillSummary kill={hover.mark.kill} finding={state.critical.get(hover.mark.kill.victimSteamId)} round={round} />
          ) : (
            <span className="font-mono text-[13px]">{clockAt(round, scale.xToTick(hover.x))}</span>
          )}
        </TimelineTip>
      )}
    </>
  );
}

/**
 * Lines, the shade over what hasn't happened yet and the head. The last two
 * follow `playhead()` straight from the animation frame: two transforms, no
 * React and no repaint.
 */
function Playhead({ scale, state, hot }: { scale: TimeScale; state: RoundState; hot: DeathMark | null }) {
  const shade = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const playing = useReplayPlayer((s) => s.playing);

  const place = useCallback(() => {
    const to = `translateX(${scale.tickToX(playhead()).toFixed(2)}px)`;
    if (shade.current) shade.current.style.transform = to;
    if (head.current) head.current.style.transform = to;
  }, [scale]);

  // Jumps while paused come through the store.
  useLayoutEffect(() => {
    place();
    return useReplayPlayer.subscribe(place);
  }, [place]);
  useEffect(() => {
    if (!playing) return;
    let id = requestAnimationFrame(function loop() {
      place();
      id = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, place]);

  return (
    <>
      <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height: LINES_HEIGHT }}>
        <Lines state={state} scale={scale} hot={hot} />
        <div ref={shade} className="absolute inset-0 bg-[var(--surface-1)] opacity-70 will-change-transform" />
      </div>
      <div ref={head} className="absolute left-0 top-0 z-[3] will-change-transform" style={{ height: LINES_HEIGHT }}>
        <div className="absolute -left-px h-full w-0.5 bg-[var(--text-primary)]" />
        <div className="absolute -left-1.5 size-3 rounded-full bg-[var(--text-primary)]" />
      </div>
    </>
  );
}

function onKeyDown(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const { round, seek, seekBy } = useReplayPlayer.getState();
  if (!round) return;
  const keys: Record<string, () => void> = {
    ArrowLeft: () => seekBy(-STEP_S),
    ArrowDown: () => seekBy(-STEP_S),
    ArrowRight: () => seekBy(STEP_S),
    ArrowUp: () => seekBy(STEP_S),
    PageDown: () => seekBy(-PAGE_S),
    PageUp: () => seekBy(PAGE_S),
    Home: () => seek(round.freezeEnd),
    End: () => seek(round.endTick),
  };
  if (!keys[e.key]) return;
  keys[e.key]();
  e.preventDefault();
  // The player's own window shortcuts must not move it a second time.
  e.stopPropagation();
}

interface PointerActions {
  hit: (x: number, y: number, touch: boolean) => DeathMark | null;
  pick: (mark: DeathMark) => void;
  setHover: (hover: { x: number; mark: DeathMark | null } | null) => void;
}

/**
 * Press or drag to scrub, click a marker to pick it, hover to look. A finger
 * scrubs only once it moves sideways, so scrolling the page over the timeline
 * doesn't jump. Playback waits while scrubbing.
 */
function usePointer(scale: TimeScale, { hit, pick, setHover }: PointerActions) {
  const press = useRef<{ x: number; y: number; scrubbing: boolean; resume: boolean } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const at = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(scale.width, Math.max(0, e.clientX - box.left)), y: e.clientY - box.top, touch: e.pointerType !== "mouse" };
  };
  /** At most one jump per animation frame, whatever the mouse's rate. */
  const scrubTo = (x: number) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => useReplayPlayer.getState().seek(scale.xToTick(x)));
  };
  const finish = () => {
    const p = press.current;
    press.current = null;
    const { playing, tick, play } = useReplayPlayer.getState();
    if (p?.resume && !playing && tick < scale.end) play();
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || press.current) return;
      const p = at(e);
      e.currentTarget.setPointerCapture(e.pointerId);
      const scrubbing = !p.touch && !hit(p.x, p.y, false);
      press.current = { x: p.x, y: p.y, scrubbing, resume: false };
      if (scrubbing) {
        startScrub(press.current);
        scrubTo(p.x);
      }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = at(e);
      const down = press.current;
      if (!down) {
        if (!p.touch) setHover({ x: p.x, mark: hit(p.x, p.y, false) });
        return;
      }
      if (!down.scrubbing && Math.abs(p.x - down.x) > DRAG_PX) startScrub(down);
      if (!down.scrubbing) return;
      setHover(null);
      scrubTo(p.x);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const down = press.current;
      if (!down) return;
      const p = at(e);
      if (!down.scrubbing) {
        const mark = hit(down.x, down.y, p.touch);
        if (mark) pick(mark);
        else useReplayPlayer.getState().seek(scale.xToTick(p.x));
      } else {
        cancelAnimationFrame(frame.current);
        useReplayPlayer.getState().seek(scale.xToTick(p.x));
      }
      finish();
    },
    onPointerCancel: finish,
    onPointerLeave: () => setHover(null),
  };
}

function startScrub(press: { scrubbing: boolean; resume: boolean }) {
  const { playing, pause } = useReplayPlayer.getState();
  press.scrubbing = true;
  press.resume = playing;
  if (playing) pause();
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
