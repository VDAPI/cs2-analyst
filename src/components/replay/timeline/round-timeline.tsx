"use client";

import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode,
} from "react";
import type { FindingView } from "@/lib/findings/view";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import {
  aliveAt, buildRoundState, deathKey, lastKillIndex, listedMoments, mistakeKey, shownCritical, type Moment, type RoundState,
} from "@/lib/replay/round-state";
import { TICK_RATE } from "@/lib/replay/types";
import { playhead, useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { goBefore, isAhead, LEAD, useAim } from "./aim";
import { KillSummary, MistakeSummary } from "./kill-text";
import {
  deathGroups, deathTargets, hitTarget, LINES_HEIGHT, mistakeMarks, rowPlaces, rowTargets, tappedDeath, TIMELINE_HEIGHT, timeScale,
  type DeathMark, type NoteSpot, type RowMark, type TimeScale,
} from "./layout";
import { EventRowContext, TimeScaleContext, type EventRow, type ExtraMark } from "./scale-context";
import { Deaths, KillLink, Lines, Mistakes, Ruler, Survivors } from "./timeline-picture";
import { TimelineTip } from "./timeline-tip";

export interface RoundTimelineProps {
  /** Our players: only their mistakes are marked. Empty = everybody's diamonds, no "!". */
  ownSteamIds: string[];
  /** A mistake was clicked: light it up and jump to it, like the list does. */
  onFinding: (f: FindingView) => void;
  /** Phone layout: fewer clock labels, the last kill always linked to its killer. */
  compact?: boolean;
  /** A tapped mistake says for a moment what it was: nothing else on the screen does. */
  explain?: boolean;
  /** Numbers of those who lived, right of the timeline: the parent keeps SURVIVORS_WIDTH free there. */
  survivors?: boolean;
  /** Drawn over the lines in the same coordinates, see scale-context.ts. */
  children?: ReactNode;
}

/** Arrow keys on the focused timeline, same step as the player's own shortcuts. */
const STEP_S = 5;
const PAGE_S = 15;
const FRESH_KILL_S = 3;
/** How long a tapped mistake's bubble stays. */
const SAID_MS = 3000;
/** A shorter pointer move is still a click. */
const DRAG_PX = 5;

const NO_NOTES: readonly NoteSpot[] = [];

/** The round as two bundles of lines, one per living player (os C "Stan 5v5"). Reads the replay-player store. */
export function RoundTimeline({ ownSteamIds, onFinding, compact = false, explain = false, survivors = false, children }: RoundTimelineProps) {
  const round = useReplayPlayer((s) => s.round);
  const loading = useReplayPlayer((s) => s.status === "loading");
  const findings = useReplayPlayer((s) => s.findings);
  const selected = useReplayPlayer((s) => s.selected);
  const [ref, width] = useWidth();
  const extras = useRef<ExtraMark[]>([]);

  const inRound = useMemo(() => findings.filter((f) => f.roundNumber === round?.number), [findings, round?.number]);
  const state = useMemo(() => round && buildRoundState(round, inRound, ownSteamIds), [round, inRound, ownSteamIds]);
  const critical = useMemo(() => state && shownCritical(state.critical, selected), [state, selected]);
  const scale = useMemo(() => (state ? timeScale(state.start, state.end, width) : null), [state, width]);
  const [noteSpots, setNotes] = useState<readonly NoteSpot[]>(NO_NOTES);
  const marks = useMemo(
    () => (state && critical && scale ? mistakeMarks(listedMoments(inRound, state.kills, ownSteamIds, selected), critical, scale) : []),
    [state, critical, scale, inRound, ownSteamIds, selected]
  );
  const places = useMemo(() => rowPlaces(marks.map((m) => m.x), noteSpots, width), [marks, noteSpots, width]);
  const mistakes = useMemo(() => marks.map((m, i) => ({ ...m, x: places.mistakes[i] })), [marks, places]);
  const row = useMemo<EventRow>(() => ({ setNotes, notes: places.notes, extras }), [places]);

  return (
    <div
      ref={ref}
      className={`relative w-full select-none transition-opacity motion-reduce:transition-none ${loading ? "opacity-50" : ""}`}
      style={{ height: TIMELINE_HEIGHT }}
    >
      {round && state && critical && scale && width > 0 && (
        <TimeScaleContext.Provider value={scale}>
          <Track {...{ round, state, critical, scale, selected, mistakes, extras, compact, explain, onFinding }} />
          {survivors && <Survivors state={state} />}
          {children && (
            <EventRowContext.Provider value={row}>
              <div className="pointer-events-none absolute inset-0 z-20">{children}</div>
            </EventRowContext.Provider>
          )}
        </TimeScaleContext.Provider>
      )}
    </div>
  );
}

interface TrackProps {
  round: LoadedRound;
  state: RoundState;
  critical: RoundState["critical"];
  scale: TimeScale;
  selected: string | null;
  mistakes: RowMark<Moment>[];
  extras: EventRow["extras"];
  compact: boolean;
  explain: boolean;
  onFinding: (f: FindingView) => void;
}

/** What is under the pointer. */
type Hit = { death: DeathMark } | { mistake: RowMark<Moment> } | { extra: ExtraMark };

function Track({ round, state, critical, scale, selected, mistakes, extras, compact, explain, onFinding }: TrackProps) {
  const t = useT();
  const groups = useMemo(() => deathGroups(state, scale), [state, scale]);
  const marks = useMemo(() => groups.flatMap((g) => g.marks), [groups]);
  // Both change about once a second, not with every tick.
  const last = useReplayPlayer((s) => lastKillIndex(state.kills, s.tick));
  const clock = useReplayPlayer((s) => clockAt(round, s.tick));
  const now = useReplayPlayer.getState().tick;
  const alive = aliveAt(state, now);

  // A jump lands before its event: until that happens, it is the one to show.
  const aim = useAim();
  const aimed = useReplayPlayer((s) => isAhead(aim, s.tick));
  const current = aimed ? state.kills.findIndex((k) => k.tick === aim.tick && deathKey(k.victimSteamId) === aim.key) : last;
  // Phones have no hover: the kill's line shows by itself, but only while it's news.
  const fresh = useReplayPlayer((s) => compact && last >= 0 && s.tick - (state.kills[last]?.tick ?? -Infinity) < FRESH_KILL_S * TICK_RATE);
  const activeId = useReplayPlayer((s) => {
    const m = mistakes.flatMap((x) => x.items).find((x) => x.items.some((f) => f.id === s.activeFindingId));
    return m && Math.abs(m.top.tick - s.tick) <= LEAD + 1 ? s.activeFindingId : null;
  });
  const players = useMemo(() => new Map([...state.lines.CT, ...state.lines.T].map((p) => [p.steamId, p])), [state]);

  const targets = useMemo(
    () => [
      ...deathTargets(groups).map((t) => ({ ...t, value: { death: t.value } as Hit })),
      ...rowTargets(mistakes).map((t) => ({ ...t, value: { mistake: t.value } as Hit })),
    ],
    [groups, mistakes]
  );
  const [hover, setHover] = useState<{ x: number; hit: Hit | null } | null>(null);
  const over = hover?.hit ?? null;
  const overDeath = over && "death" in over ? over.death : null;
  const hot = overDeath ?? (fresh || aimed ? (marks.find((m) => m.index === current) ?? null) : null);
  const [said, setSaid] = useState<{ x: number; moments: Moment[]; round: number } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const pointer = usePointer(scale, {
    hit: useCallback(
      (x, y, touch) => hitTarget([...targets, ...rowTargets(extras.current).map((t) => ({ ...t, value: { extra: t.value } }))], x, y, touch),
      [targets, extras]
    ),
    pick: useCallback(
      (h: Hit, touch: boolean) => {
        // What the bubble said is on the map now.
        setHover(null);
        setSaid(null);
        if ("extra" in h) return h.extra.open();
        if ("mistake" in h) {
          const { top } = h.mistake.items[0];
          if (explain) setSaid({ x: h.mistake.x, moments: h.mistake.items, round: round.number });
          onFinding(top);
          return goBefore({ tick: top.tick, key: mistakeKey(top.id) });
        }
        const group = touch ? groups.find((g) => g.marks.includes(h.death)) : undefined;
        const mark = group ? tappedDeath(group, useAim.getState().key, playhead(), LEAD) : h.death;
        const { kill } = mark;
        const finding = critical.get(kill.victimSteamId);
        if (finding && explain) setSaid({ x: mark.x, moments: [{ top: finding, items: [finding], death: kill }], round: round.number });
        if (finding) onFinding(finding);
        // The same moment as in the kill list, also for a mistake made a little earlier.
        goBefore({ tick: kill.tick, key: deathKey(kill.victimSteamId) });
      },
      [critical, explain, groups, onFinding, round.number]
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
        // ::before = the padding around it, so the edges and the top row are easier to hit.
        className="absolute inset-0 cursor-pointer touch-pan-y before:absolute before:-inset-x-2 before:-top-1.5 before:bottom-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--surface-1)]"
      >
        <Playhead scale={scale} state={state} hot={hot} selected={selected} />
        {state.plant && (
          <div className="absolute top-0 w-0.5 -translate-x-1/2 bg-[var(--t-gold)]" style={{ left: scale.tickToX(state.plant.tick), height: LINES_HEIGHT }} />
        )}
        {hover && !over && (
          <div className="absolute top-0 w-px bg-[var(--text-secondary)] opacity-60" style={{ left: hover.x, height: LINES_HEIGHT }} />
        )}
        {hot && <KillLink state={state} scale={scale} groups={groups} hot={hot} />}
        <div className="absolute inset-0 z-[4]">
          <Mistakes marks={mistakes} activeId={activeId} />
          <Deaths groups={groups} critical={critical} shown={overDeath?.index ?? current} last={last} selected={selected} />
        </div>
        <Ruler state={state} scale={scale} compact={compact} />
      </div>
      {said?.round === round.number && !hover && (
        <TimelineTip x={said.x}>
          <MistakeSummary moments={said.moments} players={players} round={round} />
        </TimelineTip>
      )}
      {hover && (
        <TimelineTip x={overDeath?.x ?? (over && "mistake" in over ? over.mistake.x : over && "extra" in over ? over.extra.x : hover.x)}>
          {overDeath ? (
            <KillSummary kill={overDeath.kill} finding={critical.get(overDeath.kill.victimSteamId)} round={round} />
          ) : over && "mistake" in over ? (
            <MistakeSummary moments={over.mistake.items} players={players} round={round} />
          ) : over && "extra" in over ? (
            <span className="line-clamp-2 max-w-72 text-[13px]">{over.extra.label}</span>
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
function Playhead({ scale, state, hot, selected }: { scale: TimeScale; state: RoundState; hot: DeathMark | null; selected: string | null }) {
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
        <Lines state={state} scale={scale} hot={hot} selected={selected} />
        <div ref={shade} className="absolute inset-0 bg-[var(--surface-1)] opacity-70 will-change-transform" />
      </div>
      <div ref={head} className="absolute left-0 top-0 z-[3] will-change-transform" style={{ height: LINES_HEIGHT }}>
        <div className="absolute -left-px h-full w-0.5 bg-[var(--text-primary)]" />
        {/* At the bottom: on top it would lie on the notes and mistakes. */}
        <div className="absolute -bottom-px -left-[5px] size-2.5 rounded-full bg-[var(--text-primary)]" />
      </div>
    </>
  );
}

function onKeyDown(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const { round, seek, seekBy } = useReplayPlayer.getState();
  if (!round) return;
  const keys: Record<string, () => void> = {
    // Up and down step through the events, see use-replay-keys.ts.
    ArrowLeft: () => seekBy(-STEP_S),
    ArrowRight: () => seekBy(STEP_S),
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
  hit: (x: number, y: number, touch: boolean) => Hit | null;
  pick: (hit: Hit, touch: boolean) => void;
  setHover: (hover: { x: number; hit: Hit | null } | null) => void;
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
        if (!p.touch) setHover({ x: p.x, hit: hit(p.x, p.y, false) });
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
        if (mark) pick(mark, p.touch);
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
