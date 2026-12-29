"use client";

import { Fragment, useMemo } from "react";
import { cn } from "@/lib/utils/cn";
import { ColumnsContext, usePanelState } from "./panel-state";

/**
 * Frame of a "studio" screen: one surface divided by hairlines, edge to edge in
 * the app shell. Columns inside react to the width of this frame, not of the
 * window, so the sidebar can be open or collapsed. Outside `AppShell` (public
 * pages, other paddings) pass `inset`: a bordered frame without the negative
 * margins that cancel the shell's padding.
 */
export function Studio({ children, inset, className }: { children: React.ReactNode; inset?: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "@container/studio min-w-0 border-[var(--border)] bg-[var(--surface-1)]",
        inset ? "overflow-hidden rounded-lg border" : "-mx-4 -mt-4 border-b md:-mx-6 md:-mt-6 lg:-mx-8",
        className
      )}
    >
      {/* Keyed for the same reason as the body of `Panel`. */}
      <Fragment key="body">{children}</Fragment>
    </div>
  );
}

/** Top line of a studio screen: what it is, the one big number, small facts. */
export function StudioHeader({
  as: Heading = "h1",
  title,
  center,
  meta,
}: {
  /** `h2` when the page already has its own h1. */
  as?: "h1" | "h2";
  title: React.ReactNode;
  /** The big number of the screen, e.g. `<MatchScore />`. */
  center?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <header
      className={cn(
        "grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--border)] px-3 py-2 sm:px-5",
        center && "@[45rem]/studio:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
      )}
    >
      <Heading className="col-start-1 row-start-1 truncate font-display text-xl font-bold uppercase tracking-[0.04em] sm:text-[26px] sm:leading-tight">{title}</Heading>
      {center && <div className="col-span-2 row-start-2 justify-self-center @[45rem]/studio:col-span-1 @[45rem]/studio:col-start-2 @[45rem]/studio:row-start-1">{center}</div>}
      {meta && <div className="col-start-2 row-start-1 flex flex-wrap items-center gap-x-4 gap-y-1 justify-self-end text-[13px] text-[var(--text-secondary)] sm:text-sm @[45rem]/studio:col-start-3">{meta}</div>}
    </header>
  );
}

/** "Wilki 13 : 11 Kruki"; the winner's number is lime. */
export function MatchScore({ us, them, usScore, themScore }: { us: string; them: string; usScore: number; themScore: number }) {
  const num = (mine: number, other: number) => (mine > other ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
      <b className="truncate text-right font-display text-base font-semibold sm:text-lg">{us}</b>
      <span className="flex items-center gap-2.5 font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px]">
        <span className={num(usScore, themScore)}>{usScore}</span>
        <span aria-hidden className="text-3xl font-normal text-[var(--text-tertiary)]">:</span>
        <span className={num(themScore, usScore)}>{themScore}</span>
      </span>
      <b className="truncate font-display text-base font-semibold sm:text-lg">{them}</b>
    </div>
  );
}

/** Panels under one another without columns; keeps at least one of them open. */
export function PanelGroup({ panels, children }: { panels: string[]; children: React.ReactNode }) {
  const ids = panels.join("~");
  const context = useMemo(() => ({ columns: [ids.split("~")] }), [ids]);
  return <ColumnsContext.Provider value={context}>{children}</ColumnsContext.Provider>;
}

interface Column {
  /** Ids of every `Panel` in the column, top to bottom. */
  panels: string[];
  content: React.ReactNode;
}

/**
 * Two columns side by side from 960 px of frame width, stacked below. A column
 * whose panels are all shut gives its place to the other one.
 */
export function StudioColumns({ left, right, className }: { left: Column; right: Column; className?: string }) {
  const { shut } = usePanelState();
  const leftIds = left.panels.join("~");
  const rightIds = right.panels.join("~");
  const context = useMemo(() => ({ columns: [leftIds.split("~"), rightIds.split("~")] }), [leftIds, rightIds]);
  const leftShut = left.panels.every((id) => shut.includes(id));
  const rightShut = right.panels.every((id) => shut.includes(id));

  return (
    <ColumnsContext.Provider value={context}>
      <div
        className={cn(
          "grid min-w-0 grid-cols-[minmax(0,1fr)]",
          leftShut && !rightShut
            ? "@[60rem]/studio:grid-cols-[48px_minmax(0,1fr)]"
            : rightShut && !leftShut
              ? "@[60rem]/studio:grid-cols-[minmax(0,1fr)_48px]"
              : "@[60rem]/studio:grid-cols-[minmax(0,0.842fr)_minmax(0,1fr)]",
          className
        )}
      >
        <div
          data-strip={leftShut && !rightShut}
          className="group/col flex min-w-0 flex-col border-b border-[var(--border)] @[60rem]/studio:border-b-0 @[60rem]/studio:border-r"
        >
          <Fragment key="content">{left.content}</Fragment>
        </div>
        <div data-strip={rightShut && !leftShut} data-end="true" className="group/col flex min-w-0 flex-col">
          <Fragment key="content">{right.content}</Fragment>
        </div>
      </div>
    </ColumnsContext.Provider>
  );
}
