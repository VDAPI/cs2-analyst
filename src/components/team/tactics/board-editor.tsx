"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronLeft, Copy, Download, MoreHorizontal, Play, Presentation, Redo2, Settings2, Trash2, Undo2 } from "lucide-react";
import { useToast } from "@/components/ui";
import { ReplayLink, replayHref, Studio, usePanel } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { RadarConfig } from "@/lib/canvas/radar";
import { deleteStep, insertStep, movePlayer, renamePlayer, setThrower, type BoardSide, type BoardStep, type BoardUtility } from "@/lib/team/board";
import { hasAction, moveBoardItem, thrownIn, tokenNumbers } from "@/lib/canvas/board-draw";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { BoardStage, type StageRun } from "./board-stage";
import { SaveStatus, ConflictBar } from "./save-status";
import { SelectionBar } from "./selection-bar";
import { StepAxis } from "./step-axis";
import { STEP_PANEL, StepPanel } from "./step-panel";
import { DeleteTactic, MENU_CONTENT, MENU_ITEM } from "./tactic-menu";
import { NADE_KEY, TOOLS, ToolOptions, ToolRail } from "./tool-rail";
import { useBoardDoc, type BoardDoc } from "./use-board-doc";
import { useCreateBoard } from "./use-create-board";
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
  rivals: Array<{ id: string; name: string }>;
}

const iconButton =
  "grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-11";
const NO_PLACES: BoardPlace[] = [];

/** A tactic: the map with its tools, the steps under it, the open step in words. Saves itself. */
export function BoardEditor({ teamId, boardId, initial, updatedAt, author, canEdit, radars, places: loadedPlaces, rivals }: BoardEditorProps) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { create, busy: creating } = useCreateBoard(teamId);
  const onTooBig = useCallback(() => toast({ title: t("teamTactics.tooBig"), variant: "error" }), [t, toast]);
  const board = useBoardDoc({ url: `/api/teams/${teamId}/boards/${boardId}`, initial, updatedAt, canEdit, onTooBig });
  const { doc, change, current, undo, redo } = board;
  const { steps } = doc.data;
  const [picked, setStep] = useState(0);
  // Undoing "new step" can take the open one away.
  const step = Math.min(picked, steps.length - 1);
  const [run, setRun] = useState<StageRun | null>(null);
  const [open, setOpen] = useState<"present" | "settings" | "delete" | null>(null);
  const { open: panelOpen } = usePanel(STEP_PANEL);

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
  const selected = steps[step].items.find((i) => i.id === tools.selectedId) ?? null;

  const shownItems = steps[step].items;
  const numbers = tokenNumbers(shownItems);
  const mapBox = useRef<HTMLDivElement>(null);

  const goTo = useCallback(
    (next: number) => {
      setRun(null);
      setStep(Math.min(current().data.steps.length - 1, Math.max(0, next)));
      select(null);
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
    const ok = await downloadStep({ config, mapName, steps, step, ours: doc.side, places, title: doc.name });
    if (!ok) toast({ title: t("common.error"), variant: "error" });
  }
  const saveCopy = () => void create({ name: `${doc.name.slice(0, 56)} (2)`, map: doc.map, side: doc.side, rivalId: doc.rivalId, data: doc.data });

  const rival = rivals.find((r) => r.id === doc.rivalId);
  const source = doc.data.source;
  const stage = useMemo(() => ({ config, mapName, steps, ours: doc.side as BoardSide | null, places }), [config, doc.side, mapName, places, steps]);

  return (
    <Studio className="md:-mb-6">
      <div
        className={cn(
          // relative: hidden texts far down must not stretch the page
          "relative grid min-w-0 grid-cols-[minmax(0,1fr)] lg:h-dvh lg:min-h-[520px] lg:grid-rows-[auto_minmax(0,1fr)_auto]",
          canEdit ? (panelOpen ? "lg:grid-cols-[64px_minmax(0,1fr)_304px]" : "lg:grid-cols-[64px_minmax(0,1fr)_48px]") : panelOpen ? "lg:grid-cols-[0_minmax(0,1fr)_304px]" : "lg:grid-cols-[0_minmax(0,1fr)_48px]"
        )}
      >
        <header className="flex min-h-[52px] min-w-0 items-center gap-1 border-b border-[var(--border)] pl-1 pr-1 sm:gap-2 sm:pr-3 lg:col-span-3 lg:min-h-14">
          <Link href={`/team/${teamId}/boards`} aria-label={t("teamTactics.back")} title={t("teamTactics.back")} className={iconButton}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Link>
          <div className="flex min-w-0 max-sm:flex-col sm:items-baseline sm:gap-3">
            <h1 className="min-w-0 truncate font-display text-lg font-bold leading-tight tracking-[0.02em] sm:text-2xl">{doc.name}</h1>
            <span className="flex shrink-0 items-baseline gap-1.5 text-sm text-[var(--text-secondary)] max-sm:text-[13px] max-sm:leading-4">
              {doc.side && (
                <b className="font-mono" style={{ color: SIDE_VAR[doc.side] }}>
                  {doc.side}
                </b>
              )}
              {doc.name !== mapName && mapName}
            </span>
            {rival && !doc.name.includes(rival.name) && (
              <Link href={`/team/${teamId}/rivals/${rival.id}?map=${doc.map}`} className="min-w-0 truncate rounded text-sm text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-md:hidden">
                {t("teamTactics.vs", { name: rival.name })}
              </Link>
            )}
          </div>
          <span className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {canEdit && <SaveStatus state={board.save} onRetry={board.flush} />}
            {source && <ReplayLink target={source} className="max-sm:hidden" />}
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
                setOpen("present");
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
                  {source && (
                    <Menu.Item className={cn(MENU_ITEM, "sm:hidden")} asChild>
                      <Link href={replayHref(source)}>
                        <Play aria-hidden />
                        {t("studio.replay")} <span className="font-mono text-[var(--text-secondary)]">R{source.round}</span>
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
        <div ref={mapBox} className="relative flex h-[calc(100dvh-var(--topbar-height)-var(--bottom-nav-height)-env(safe-area-inset-bottom)-52px-72px-52px-48px)] min-h-[260px] min-w-0 flex-col md:max-lg:h-[calc(100dvh-var(--topbar-height)-52px-72px-52px-48px)] lg:col-start-2 lg:row-start-2 lg:h-auto lg:min-h-0">
          {(board.save === "conflict" || board.save === "gone") && <ConflictBar gone={board.save === "gone"} busy={creating} onTheirs={board.takeTheirs} onCopy={saveCopy} />}
          <BoardStage
            {...stage}
            step={step}
            label={t("teamTactics.mapLabel", { name: doc.name, map: mapName, n: step + 1 })}
            selectedId={tools.selectedId}
            draft={tools.draft}
            run={run}
            onStep={setStep}
            onEnd={() => setRun(null)}
            input={canEdit ? tools.input : undefined}
            precise={canEdit && tools.tool !== "select"}
            overlay={(view) =>
              // With "Ruch" and "Granat" the selected player is who goes or throws, not something to change.
              canEdit && selected && !tools.draft && (tools.tool === "nade" ? selected.kind === "util" : tools.tool !== "way") ? (
                <SelectionBar
                  item={selected}
                  view={view}
                  raised={tools.tool !== "select"}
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
          </BoardStage>
        </div>

        <StepAxis
          steps={steps}
          step={step}
          playing={!!run}
          onPick={goTo}
          onPlay={steps.length > 1 || hasAction(steps, 0) ? play : null}
          onAdd={canEdit ? addStep : null}
          className="h-[72px] border-t border-[var(--border)] lg:col-start-2 lg:row-start-3 lg:h-20"
        />
        {canEdit && <ToolRail tools={tools} className="border-t border-[var(--border)] lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:border-r lg:border-t-0" />}

        <div data-strip={!panelOpen} data-end="true" className="group/col flex min-w-0 flex-col border-t border-[var(--border)] lg:col-start-3 lg:row-span-2 lg:row-start-2 lg:min-h-0 lg:border-l lg:border-t-0">
          <StepPanel
            steps={steps}
            step={step}
            ours={doc.side}
            places={places}
            selectedId={tools.selectedId}
            onSelect={(id) => {
              setRun(null);
              select(tools.selectedId === id ? null : id);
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
          name={doc.name}
          start={step}
          onClose={(at) => {
            setOpen(null);
            setStep(at);
          }}
        />
      )}
      {open === "settings" && (
        <BoardSettings
          doc={doc}
          maps={Object.keys(radars)}
          rivals={rivals}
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
