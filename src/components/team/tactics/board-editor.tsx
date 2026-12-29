"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronLeft, Copy, Download, MoreHorizontal, Play, Presentation, Redo2, Settings2, Trash2, Undo2, Users } from "lucide-react";
import { useToast } from "@/components/ui";
import { ReplayLink, replayHref, Studio, usePanel } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { RadarConfig } from "@/lib/canvas/radar";
import { ROUND_CLOCK_S, deleteStep, insertStep, movePlayer, renamePlayer, setNadeClock, setStepClock, setThrower, clockText, type BoardSide, type BoardStep, type BoardUtility } from "@/lib/team/board";
import { boardNick, boardTitle, castBoard, castSlots, firstCast, isTheirs, swapCast, uncast, type BoardCast } from "@/lib/team/board-cast";
import { hasAction, moveBoardItem, tokenNumbers } from "@/lib/canvas/board-draw";
import { thrownIn } from "@/lib/team/board-time";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { BoardStage, type StageRun } from "./board-stage";
import { CastList } from "./cast-list";
import { NADE_KEY } from "./nades";
import { SaveStatus, ConflictBar } from "./save-status";
import { SelectionBar } from "./selection-bar";
import { StepAxis } from "./step-axis";
import { STEP_PANEL, StepPanel } from "./step-panel";
import { TaskStrip } from "./step-tasks";
import { DeleteTactic, MENU_CONTENT, MENU_ITEM } from "./tactic-menu";
import { TOOLS, ToolOptions, ToolRail } from "./tool-rail";
import { useBoardDoc, type BoardDoc } from "./use-board-doc";
import { useCreateBoard } from "./use-create-board";
import { numbered, usePlayback, useWide } from "./use-playback";
import { useTools } from "./use-tools";

const Present = dynamic(() => import("./present").then((m) => m.Present), { ssr: false });
const BoardSettings = dynamic(() => import("./board-settings").then((m) => m.BoardSettings), { ssr: false });

interface BoardEditorProps {
  teamId: string;
  boardId: string;
  initial: BoardDoc;
  updatedAt: string;
  author: string | null;
  canEdit: boolean;
  /** Radars by map name, for a change of map. */
  radars: Record<string, RadarConfig>;
  /** Callouts of the map the page was opened with. */
  places: BoardPlace[];
  /** With every nick their players have used in the demos. */
  rivals: Array<{ id: string; name: string; nicks: string[] }>;
  /** Our five and the bench, to put into the tactic. */
  cast: BoardCast;
  /** The viewer's own nick on the board, when he is one of the five. */
  me: string | null;
  /** The step the tactic opens on. */
  opensAt: number;
  /** Tick at 1:55 of the round it comes from. */
  roundStart: { tick: number; rate: number } | null;
  /** The link asks for the show ("?present=1"). */
  presenting: boolean;
}

const iconButton =
  "grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-11";
const NO_PLACES: BoardPlace[] = [];

/** A tactic: the map with its tools, the steps under it, the open step in words. Saves itself. */
export function BoardEditor({ teamId, boardId, initial, updatedAt, author, canEdit, radars, places: loadedPlaces, rivals, cast, me, opensAt, roundStart, presenting }: BoardEditorProps) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { create, busy: creating } = useCreateBoard(teamId);
  const onTooBig = useCallback(() => toast({ title: t("teamTactics.tooBig"), variant: "error" }), [t, toast]);
  const board = useBoardDoc({ url: `/api/teams/${teamId}/boards/${boardId}`, initial, updatedAt, canEdit, onTooBig });
  const { doc, change, current, undo, redo } = board;
  const { steps } = doc.data;
  const [picked, setStep] = useState(opensAt);
  // Undoing "new step" can take the open one away.
  const step = Math.min(picked, steps.length - 1);
  const [run, setRun] = useState<StageRun | null>(null);
  const [open, setOpen] = useState<"present" | "settings" | "delete" | null>(presenting ? "present" : null);
  const { open: panelOpen } = usePanel(STEP_PANEL);
  const wide = useWide();
  const { head, flying, onFrame } = usePlayback(steps.length);
  const mine = me ? (steps.flatMap((s) => s.items).find((i) => i.kind === "player" && i.label === me)?.id ?? null) : null;

  const config = radars[doc.map] ?? null;
  // The callouts come from the server for the stored map: ask again once another one is saved.
  const otherMap = doc.map !== initial.map;
  const places = otherMap ? NO_PLACES : loadedPlaces;
  const refreshPlaces = otherMap && board.save === "saved";
  useEffect(() => {
    if (refreshPlaces) router.refresh();
  }, [refreshPlaces, router]);
  const mapName = mapDisplayName(doc.map);
  const onFull = useCallback(() => toast({ title: t("teamTactics.full"), variant: "error" }), [t, toast]);
  const setSteps = useCallback((next: BoardStep[], key?: string) => change({ data: { ...current().data, steps: next } }, { key }), [change, current]);
  const tools = useTools({ step, current, change, preview: board.preview, unitNorm: config ? 1 / (config.scale * config.width) : 1 / 5120, newText: t("teamTactics.newText"), onFull });
  const { select } = tools;
  // Somebody who only came to look sees his own job first.
  const [watched, setWatched] = useState(canEdit ? null : mine);
  const selected = steps[step].items.find((i) => i.id === tools.selectedId) ?? null;

  // ─── Who plays it ───
  const rival = rivals.find((r) => r.id === doc.rivalId);
  const theirs = !!rival && isTheirs(doc.data, doc.side, rival.nicks);
  const slots = doc.side ? castSlots(steps, doc.side) : [];
  const nicks = [...cast.five, ...cast.bench].map((p) => boardNick(p.name));
  const canCast = canEdit && slots.length > 0 && cast.five.length > 0;
  /** Nobody of ours is on it yet. */
  const uncasted = canCast && !slots.some((p) => nicks.includes(p.label));
  const [casting, setCasting] = useState(false);
  /** The first of two who change jobs. */
  const [swapping, setSwapping] = useState<string | null>(null);
  const openCast = (on: boolean) => {
    setRun(null);
    setSwapping(null);
    if (on) tools.pick("select");
    if (on && uncasted) change({ data: castBoard(doc.data, firstCast(slots, cast)) });
    setCasting(on);
  };
  const pickCast = (id: string | null) => {
    if (id == null || id === swapping) return setSwapping(null);
    if (!slots.some((p) => p.id === id)) return;
    if (!swapping) return setSwapping(id);
    change({ data: swapCast(current().data, swapping, id) });
    setSwapping(null);
  };

  const shownItems = steps[step].items;
  const numbers = tokenNumbers(steps);
  // A picked player stays picked over the steps, also the ones he is not in.
  const focus = casting ? swapping : canEdit ? (tools.selectedId && numbers.has(tools.selectedId) ? tools.selectedId : null) : watched;
  const setFocus = canEdit ? select : setWatched;
  const mapBox = useRef<HTMLDivElement>(null);

  /** A chosen player goes along to the next step, anything else is only in this one. */
  const keep = useRef(false);
  keep.current = focus != null;
  const goTo = useCallback(
    (next: number) => {
      setRun(null);
      setStep(Math.min(current().data.steps.length - 1, Math.max(0, next)));
      if (!keep.current) select(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- select only wraps setters
    [current]
  );
  const play = () => {
    if (run) return setRun(null);
    if (step >= steps.length - 1) setStep(0);
    setRun({ to: steps.length });
  };
  const addStep = () => {
    if (setSteps(insertStep(current().data.steps, step))) goTo(step + 1);
  };

  /** The show has its own address, to send to the five. */
  const show = (on: boolean) => {
    setOpen(on ? "present" : null);
    window.history.replaceState(null, "", on ? "?present=1" : window.location.pathname);
  };

  // ─── Keyboard ───
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (open || target?.closest("input, textarea, select, [role=menu], [role=dialog]")) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const act = (fn: (() => void) | null | undefined) => {
      e.preventDefault();
      fn?.();
    };
    if (casting && (key === "escape" || key === "enter") && !(key === "enter" && target?.closest("button, a"))) return act(() => openCast(false));
    if (casting && !["arrowleft", "arrowright", " "].includes(key) && !mod) return;
    if (!mod && /^[0-9]$/.test(key)) return act(() => setFocus(numbered(steps, doc.side, key, focus)));
    if (key === " ") return target?.closest("button, a") ? undefined : act(play);
    if (canEdit && selected && !mod && key.startsWith("arrow")) {
      const d = e.shiftKey ? 0.02 : 0.004;
      const [dx, dy] = [key === "arrowleft" ? -d : key === "arrowright" ? d : 0, key === "arrowup" ? -d : key === "arrowdown" ? d : 0];
      return act(() =>
        setSteps(
          selected.kind === "player"
            ? movePlayer(steps, step, selected.id, selected.x + dx, selected.y + dy)
            : steps.map((s, i) => (i === step ? { ...s, items: s.items.map((it) => (it.id === selected.id && !("by" in it && it.kind === "arrow") ? moveBoardItem(it, dx, dy) : it)) } : s)),
          `nudge-${selected.id}`
        )
      );
    }
    if (key === "arrowleft" || key === "arrowright") return mod ? undefined : act(() => goTo(step + (key === "arrowleft" ? -1 : 1)));
    if (!canEdit) return;
    if (mod) {
      if (key === "s") act(board.flush);
      else if (key === "z") act(e.shiftKey ? redo : undo);
      else if (key === "y") act(redo);
      return;
    }
    if (e.altKey) return;
    if (key === "delete" || key === "backspace") return selected && act(tools.remove);
    if (key === "escape") return act(() => tools.pick("select"));
    if (key === "n") return act(addStep);
    const tool = TOOLS.find((x) => x.key.toLowerCase() === key);
    if (tool) return act(() => tools.pick(tool.tool));
    const nade = (Object.keys(NADE_KEY) as BoardUtility[]).find((n) => NADE_KEY[n].toLowerCase() === key);
    if (nade) act(() => tools.pickNade(nade));
  };
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function exportPng() {
    const { downloadStep } = await import("./export-png");
    const ok = await downloadStep({ config, mapName, steps, step, ours: doc.side, places, title: [title, theirs && rival?.name].filter(Boolean).join(" · ") });
    if (!ok) toast({ title: t("common.error"), variant: "error" });
  }
  const saveCopy = () => void create({ name: `${doc.name.slice(0, 56)} (2)`, map: doc.map, side: doc.side, rivalId: doc.rivalId, data: doc.data });

  const source = doc.data.source;
  const title = boardTitle(doc.name, { rival: rival?.name, round: source?.round });
  const whose = rival && t(theirs ? "teamTactics.theyPlay" : "teamTactics.weOn", { name: rival.name });
  const clock = steps[step].clock;
  // The replay opens at the step on the screen, not always at the same moment.
  const replayAt = source && { ...source, tick: roundStart && clock != null ? Math.round(roundStart.tick + (ROUND_CLOCK_S - clock) * roundStart.rate) : source.tick };
  const castList = (className: string) =>
    doc.side && (
      <CastList
        steps={steps}
        side={doc.side}
        places={places}
        cast={cast}
        was={doc.data.was ?? {}}
        picked={swapping}
        onPick={pickCast}
        onSwap={(a, b) => {
          setSwapping(null);
          change({ data: swapCast(current().data, a, b) });
        }}
        onBench={(name) => {
          if (swapping) change({ data: castBoard(current().data, new Map([[swapping, name]])) });
          setSwapping(null);
        }}
        onRestore={() => {
          setCasting(false);
          change({ data: uncast(current().data) });
        }}
        onDone={() => openCast(false)}
        className={className}
      />
    );
  // A phone has room for the ways or for the grenades: whoever is picked gets his own.
  const bare = casting && !wide;
  const shown = useMemo(() => (bare ? steps.map((s) => ({ ...s, items: s.items.filter((i) => i.kind !== "util" || (swapping != null && i.by === swapping)) })) : steps), [bare, steps, swapping]);
  const stage = useMemo(() => ({ config, mapName, steps: shown, ours: doc.side as BoardSide | null, places }), [config, doc.side, mapName, places, shown]);

  return (
    <Studio className="md:-mb-6">
      <div
        className={cn(
          // relative: hidden texts far down must not stretch the page
          "relative grid min-w-0 grid-cols-[minmax(0,1fr)] lg:h-dvh lg:min-h-[520px] lg:grid-rows-[auto_minmax(0,1fr)_auto]",
          canEdit ? (panelOpen || casting ? "lg:grid-cols-[64px_minmax(0,1fr)_304px]" : "lg:grid-cols-[64px_minmax(0,1fr)_48px]") : panelOpen ? "lg:grid-cols-[0_minmax(0,1fr)_304px]" : "lg:grid-cols-[0_minmax(0,1fr)_48px]"
        )}
      >
        <header className="flex min-h-[52px] min-w-0 items-center gap-1 border-b border-[var(--border)] pl-1 pr-1 sm:gap-2 sm:pr-3 lg:col-span-3 lg:min-h-14">
          <Link href={`/team/${teamId}/boards`} aria-label={t("teamTactics.back")} title={t("teamTactics.back")} className={iconButton}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Link>
          <div className="flex min-w-0 max-sm:flex-col sm:items-baseline sm:gap-3">
            <h1 title={title} className="min-w-0 truncate font-display text-lg font-bold leading-tight tracking-[0.02em] sm:text-2xl">{title}</h1>
            <span className="flex min-w-0 shrink-0 items-baseline gap-1.5 whitespace-nowrap text-sm text-[var(--text-secondary)] max-sm:text-[13px] max-sm:leading-4">
              {doc.side && (
                <b className="font-mono" style={{ color: SIDE_VAR[doc.side] }}>
                  {doc.side}
                </b>
              )}
              {title !== mapName && <span>{mapName}</span>}
              {rival && (
                <>
                  <span aria-hidden>·</span>
                  <span className="truncate sm:hidden">{rival.name}</span>
                  <Link href={`/team/${teamId}/rivals/${rival.id}?map=${doc.map}`} className="truncate rounded text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-sm:hidden">
                    {whose}
                  </Link>
                </>
              )}
              {source && <span className="font-mono tabular-nums">· R{source.round}</span>}
            </span>
          </div>
          <span className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {canEdit && <SaveStatus state={board.save} onRetry={board.flush} />}
            {canCast && (
              <button
                type="button"
                aria-pressed={casting}
                aria-label={uncasted ? t("teamTactics.castUs") : undefined}
                title={uncasted ? t("teamTactics.castUs") : undefined}
                onClick={() => openCast(!casting)}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-2 rounded-md border px-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 max-lg:hidden",
                  uncasted || casting ? "border-[var(--accent)] bg-[var(--accent-muted)]" : "border-[var(--border-hover)]"
                )}
              >
                <Users className="h-[18px] w-[18px]" aria-hidden />
                {t(uncasted ? "teamTactics.castShort" : "teamTactics.cast")}
              </button>
            )}
            {replayAt && <ReplayLink target={replayAt} time={clock != null ? clockText(clock) : undefined} className="max-sm:hidden" />}
            {canEdit && (
              <>
                <button type="button" onClick={undo ?? undefined} disabled={!undo} aria-label={t("teamTactics.undo")} title={`${t("teamTactics.undo")} (Ctrl+Z)`} className={iconButton}>
                  <Undo2 className="h-[18px] w-[18px]" aria-hidden />
                </button>
                <button type="button" onClick={redo ?? undefined} disabled={!redo} aria-label={t("teamTactics.redo")} title={`${t("teamTactics.redo")} (Ctrl+Y)`} className={cn(iconButton, "max-sm:hidden")}>
                  <Redo2 className="h-[18px] w-[18px]" aria-hidden />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setRun(null);
                show(true);
              }}
              className="flex h-9 shrink-0 items-center gap-2 rounded-md border border-[var(--border-hover)] px-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
            >
              <Presentation className="h-[18px] w-[18px]" aria-hidden />
              <span className="max-sm:sr-only">{t("teamTactics.present")}</span>
            </button>
            <Menu.Root modal={false}>
              <Menu.Trigger aria-label={t("teamTactics.more")} className={iconButton}>
                <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={4} collisionPadding={12} className={MENU_CONTENT}>
                  {canEdit && (
                    <>
                      <Menu.Item className={cn(MENU_ITEM, "sm:hidden")} disabled={!redo} onSelect={() => redo?.()}>
                        <Redo2 aria-hidden />
                        {t("teamTactics.redo")}
                      </Menu.Item>
                      <Menu.Item className={MENU_ITEM} onSelect={() => setOpen("settings")}>
                        <Settings2 aria-hidden />
                        {t("teamTactics.settings")}
                      </Menu.Item>
                    </>
                  )}
                  {replayAt && (
                    <Menu.Item className={cn(MENU_ITEM, "sm:hidden")} asChild>
                      <Link href={replayHref(replayAt)}>
                        <Play aria-hidden />
                        {t("studio.replay")} <span className="font-mono text-[var(--text-secondary)]">R{replayAt.round}{clock != null && ` ${clockText(clock)}`}</span>
                      </Link>
                    </Menu.Item>
                  )}
                  <Menu.Item className={MENU_ITEM} disabled={creating} onSelect={saveCopy}>
                    <Copy aria-hidden />
                    {t("teamTactics.duplicate")}
                  </Menu.Item>
                  <Menu.Item className={MENU_ITEM} onSelect={() => void exportPng()}>
                    <Download aria-hidden />
                    {t("teamTactics.png")}
                  </Menu.Item>
                  {canEdit && (
                    <Menu.Item className={cn(MENU_ITEM, "text-[var(--mistake)] [&_svg]:text-[var(--mistake)]")} onSelect={() => setOpen("delete")}>
                      <Trash2 aria-hidden />
                      {t("teamTactics.delete")}
                    </Menu.Item>
                  )}
                  {author && (
                    <Menu.Label className="border-t border-[var(--border)] px-2.5 pb-1 pt-2 text-xs text-[var(--text-tertiary)]">
                      {t("teamTactics.author", { name: author })}
                      {!canEdit && <span className="block max-w-56">{t("teamTactics.readOnly")}</span>}
                    </Menu.Label>
                  )}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </span>
        </header>

        {/* On phones the map takes the screen that is left, with the step's first line peeking out below. */}
        <div
          ref={mapBox}
          className={cn(
            "relative flex min-h-[260px] min-w-0 flex-col lg:col-start-2 lg:row-start-2 lg:h-auto lg:min-h-0",
            casting
              ? "h-[calc(100dvh-var(--topbar-height)-var(--bottom-nav-height)-env(safe-area-inset-bottom)-52px)] md:max-lg:h-[calc(100dvh-var(--topbar-height)-52px)]"
              : "h-[calc(100dvh-var(--topbar-height)-var(--bottom-nav-height)-env(safe-area-inset-bottom)-52px-72px-52px-48px)] md:max-lg:h-[calc(100dvh-var(--topbar-height)-52px-72px-52px-48px)]"
          )}
        >
          {(board.save === "conflict" || board.save === "gone") && <ConflictBar gone={board.save === "gone"} busy={creating} onTheirs={board.takeTheirs} onCopy={saveCopy} />}
          <BoardStage
            {...stage}
            step={step}
            label={t("teamTactics.mapLabel", { name: title, map: mapName, n: step + 1 })}
            selectedId={tools.selectedId}
            draft={tools.draft}
            run={run}
            onStep={setStep}
            onEnd={() => setRun(null)}
            onFrame={onFrame}
            focus={focus}
            names={casting || !(wide && panelOpen)}
            onPlayer={casting ? (id) => pickCast(id ?? null) : canEdit ? undefined : setFocus}
            input={canEdit && !casting ? tools.input : undefined}
            precise={canEdit && tools.tool !== "select"}
            overlay={(view) =>
              // With "Ruch" and "Granat" the selected player is who goes or throws, not something to change.
              canEdit && !casting && selected && !tools.draft && (tools.tool === "nade" ? selected.kind === "util" : tools.tool !== "way") ? (
                <SelectionBar
                  item={selected}
                  view={view}
                  raised={tools.tool !== "select" ? 60 : 0}
                  nicks={nicks}
                  onClock={selected.kind === "util" && thrownIn(steps, step, selected.id) ? (at) => setSteps(steps.map((s, i) => (i === step ? setNadeClock(s, selected.id, at) : s))) : null}
                  throwers={
                    selected.kind === "util" && thrownIn(steps, step, selected.id)
                      ? shownItems.flatMap((i) => (i.kind === "player" && (!doc.side || i.side === doc.side) ? [{ id: i.id, side: i.side, number: numbers.get(i.id) ?? "", name: i.label }] : []))
                      : []
                  }
                  onThrower={(by) => setSteps(steps.map((s, i) => (i === step ? setThrower(s, selected.id, by) : s)))}
                  renaming={tools.renaming}
                  onRenaming={tools.setRenaming}
                  onRemove={tools.remove}
                  onRename={(text) =>
                    setSteps(
                      selected.kind === "player"
                        ? renamePlayer(steps, selected.id, text)
                        : steps.map((s, i) => (i === step ? { ...s, items: s.items.map((it) => (it.id === selected.id && it.kind === "text" ? { ...it, text } : it)) } : s)),
                      `text-${selected.id}`
                    )
                  }
                />
              ) : null
            }
            className="flex-1"
          >
            {canEdit && !run && <ToolOptions tools={tools} className="absolute left-2 max-lg:bottom-2 lg:top-2" />}
            {uncasted && !casting && !run && !focus && tools.tool === "select" && (
              <button
                type="button"
                onClick={() => openCast(true)}
                aria-label={t("teamTactics.castUs")}
                className="absolute bottom-2 right-2 flex h-11 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--accent)] bg-[var(--surface-2)] px-4 text-sm font-semibold text-[var(--text-primary)] shadow-[var(--shadow-md)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none lg:hidden"
              >
                <Users className="h-[18px] w-[18px]" aria-hidden />
                {t("teamTactics.castShort")}
              </button>
            )}
          </BoardStage>
          {!wide && !casting && <TaskStrip steps={steps} step={step} ours={doc.side} places={places} focus={tools.tool === "select" ? focus : null} onFocus={setFocus} onCast={canCast && !uncasted ? () => openCast(true) : undefined} />}
          {!wide && casting && castList("border-t border-[var(--border)]")}
        </div>

        <StepAxis
          steps={steps}
          step={step}
          playing={!!run}
          onPick={goTo}
          onPlay={steps.length > 1 || hasAction(steps, 0) ? play : null}
          onAdd={canEdit ? addStep : null}
          head={head}
          className={cn("h-[72px] border-t border-[var(--border)] lg:col-start-2 lg:row-start-3 lg:h-20", casting && "max-lg:hidden")}
        />
        {canEdit && <ToolRail tools={tools} className={cn("border-t border-[var(--border)]", casting && "max-lg:hidden lg:pointer-events-none lg:opacity-35", "lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:border-r lg:border-t-0")} />}

        {wide && casting && castList("col-start-3 row-span-2 row-start-2 border-l border-[var(--border)]")}
        <div data-strip={!panelOpen} data-end="true" className={cn("group/col flex min-w-0 flex-col border-t border-[var(--border)] lg:col-start-3 lg:row-span-2 lg:row-start-2 lg:min-h-0 lg:border-l lg:border-t-0", casting && "hidden")}>
          <StepPanel
            steps={steps}
            step={step}
            ours={doc.side}
            places={places}
            focus={focus}
            selectedId={tools.selectedId}
            flying={flying}
            onClock={(clock) => setSteps(steps.map((s, i) => (i === step ? setStepClock(s, clock) : s)))}
            onSelect={(id) => {
              const nade = shownItems.find((i) => i.id === id && i.kind === "util");
              if (canEdit) select(tools.selectedId === id ? null : id);
              else setWatched((had) => ((who) => (who === had ? null : who))(nade?.kind === "util" ? (nade.by ?? null) : id));
              // On a phone the list is under the map, and what can be done with it is on the map.
              mapBox.current?.scrollIntoView({ block: "nearest" });
            }}
            onChange={canEdit ? (patch, key) => setSteps(steps.map((s, i) => (i === step ? { ...s, ...patch } : s)), key || undefined) : null}
            onDelete={canEdit ? () => setSteps(deleteStep(steps, step)) && goTo(step - 1) : null}
          />
        </div>
      </div>

      {open === "present" && (
        <Present
          {...stage}
          steps={steps}
          name={title}
          sub={[title, theirs && rival?.name].filter(Boolean).join(" · ")}
          start={step}
          me={canEdit ? focus : mine}
          onClose={(at) => {
            show(false);
            setStep(at);
          }}
        />
      )}
      {open === "settings" && (
        <BoardSettings
          doc={doc}
          maps={Object.keys(radars)}
          rivals={rivals}
          theirs={theirs}
          onClose={() => {
            setOpen(null);
            board.flush();
          }}
          onChange={(patch, key) => change(patch, { key })}
        />
      )}
      {open === "delete" && (
        <DeleteTactic
          teamId={teamId}
          board={{ id: boardId, name: doc.name }}
          onClose={() => setOpen(null)}
          onDelete={() => {
            board.forget();
            router.push(`/team/${teamId}/boards`);
          }}
        />
      )}
    </Studio>
  );
}
