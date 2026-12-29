"use client";

import { Fragment } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { usePanel } from "./panel-state";

interface PanelProps {
  /** "<screen>.<section>"; the open state is remembered under it. */
  id: string;
  title: string;
  /** What stays visible when the panel is shut: its result, not a description. */
  summary?: React.ReactNode;
  /** Same, for the 48 px strip of a shut column; defaults to `summary` stacked. */
  stripSummary?: React.ReactNode;
  /** Header content of an open panel (stepper, legend, one button). */
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

/**
 * One collapsible section. Panels share hairlines instead of being separate
 * cards; inside `StudioColumns` a column whose panels are all shut becomes a
 * 48 px strip with the title set vertically.
 */
export function Panel({ id, title, summary, stripSummary, actions, children, className, bodyClassName }: PanelProps) {
  const { open, toggle } = usePanel(id);
  const bodyId = `panel-${id.replaceAll(".", "-")}`;

  return (
    <section
      aria-label={title}
      data-open={open}
      className={cn("flex min-w-0 flex-col border-b border-[var(--border)] last:border-b-0", open && "grow", className)}
    >
      <header
        className={cn(
          "flex min-h-12 min-w-0 flex-wrap items-center gap-x-1.5 px-3 sm:gap-x-3 sm:px-5 @[72rem]/studio:gap-x-4 lg:min-h-11",
          open && "border-b border-[var(--border)]",
          "@[60rem]/studio:group-data-[strip=true]/col:flex-col @[60rem]/studio:group-data-[strip=true]/col:gap-2 @[60rem]/studio:group-data-[strip=true]/col:px-0 @[60rem]/studio:group-data-[strip=true]/col:pb-4",
        )}
      >
        <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em] @[60rem]/studio:group-data-[strip=true]/col:w-full">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={bodyId}
            className={cn(
              "group/tog -ml-1.5 flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md uppercase tracking-[inherit] px-1.5 text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none",
              "@[60rem]/studio:group-data-[strip=true]/col:ml-0 @[60rem]/studio:group-data-[strip=true]/col:w-full @[60rem]/studio:group-data-[strip=true]/col:justify-start @[60rem]/studio:group-data-[strip=true]/col:px-0 @[60rem]/studio:group-data-[strip=true]/col:pt-4 @[60rem]/studio:group-data-[strip=true]/col:[writing-mode:vertical-rl]",
            )}
          >
            <ChevronDown
              aria-hidden
              className={cn(
                "h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 group-hover/tog:text-[var(--text-primary)]",
                !open && "-rotate-90",
                "@[60rem]/studio:group-data-[strip=true]/col:group-data-[end=true]/col:rotate-90",
              )}
            />
            {title}
          </button>
        </h2>
        {open ? (
          <Fragment key="actions">{actions}</Fragment>
        ) : (
          <>
            {summary && (
              <div className="ml-auto flex min-w-0 items-center gap-3 font-mono text-sm font-semibold tabular-nums @[60rem]/studio:group-data-[strip=true]/col:hidden">
                {summary}
              </div>
            )}
            {(stripSummary ?? summary) && (
              <div className="hidden flex-col items-center gap-2 font-mono text-[13px] font-semibold tabular-nums @[60rem]/studio:group-data-[strip=true]/col:flex">
                {stripSummary ?? summary}
              </div>
            )}
          </>
        )}
      </header>
      <div id={bodyId} hidden={!open} className={cn("min-w-0 grow", open && "flex flex-col", bodyClassName)}>
        {/* The key keeps this fragment: when the content comes in a late chunk of the page, it suspends
            and not the div, which React in Next 15 would hydrate twice from the wrong node (error #418). */}
        <Fragment key="body">{open ? children : null}</Fragment>
      </div>
    </section>
  );
}
