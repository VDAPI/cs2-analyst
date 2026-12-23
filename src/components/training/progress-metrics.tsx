"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { ChangeKey, ChartSpan, FormChange } from "@/lib/progress/compare";
import { formatProgressValue } from "@/lib/progress/format";
import { cn } from "@/lib/utils/cn";
import { CHANGE, ChangeIcon, lineTone } from "./progress-change";
import { MatchChart, Sparkline, type ChartMatch, type ChartMetric } from "./progress-chart";

export interface MetricRow {
  metric: ChartMetric;
  /** Average of the whole window. */
  value: number | null;
  /** Enough tries behind that average. */
  enough: boolean;
  form: FormChange;
  change: ChangeKey;
  /** The goal set for it, else the one we'd offer. */
  target: number | null;
}

/** "↗ 2 ↘ 5 z 24": what the shut section says, out of the metrics that could be compared at all. */
export function MetricsSummary({ rows }: { rows: MetricRow[] }) {
  const t = useT();
  const groups = [
    { key: "better", rows: rows.filter((r) => r.change === "better") },
    { key: "worse", rows: rows.filter((r) => r.change === "worse" || r.change === "worseMet") },
  ] as const;
  const judged = rows.filter((r) => r.form.change != null).length;
  if (groups.every((g) => g.rows.length === 0)) return <span className="font-sans font-normal text-[var(--text-secondary)]">{t(judged > 0 ? "trening.postep.noClear" : "trening.postep.alone")}</span>;
  const arrows = groups.map((g) => {
    if (g.rows.length === 0) return null;
    // Down but on goal everywhere is nothing to be red about.
    const change = g.key === "worse" && g.rows.every((r) => r.change === "worseMet") ? "worseMet" : g.key;
    return (
      <span key={g.key} className="inline-flex items-center gap-1.5">
        <ChangeIcon change={change} label={t(`trening.postep.${change}`)} />
        <span style={{ color: CHANGE[change].tone }}>{g.rows.length}</span>
      </span>
    );
  });
  return (
    <>
      {arrows}
      <span className="-ml-1.5 font-normal text-[var(--text-tertiary)]">{t("trening.postep.outOf", { n: judged })}</span>
    </>
  );
}

/** Every tracked number: line, average, direction; a tap opens it match by match. */
export function ProgressMetrics({ rows, matches, span }: { rows: MetricRow[]; matches: ChartMatch[]; span: ChartSpan }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="-mb-px grid grid-flow-row-dense grid-cols-1 @[60rem]/studio:grid-cols-2">
      {rows.map(({ metric, value, enough, form, change, target }) => {
        const isOpen = open === metric.key;
        const bodyId = `metric-${metric.key}`;
        return (
          <li key={metric.key} className={cn("min-w-0 border-b border-[var(--border)]", isOpen && "@[60rem]/studio:col-span-2")}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={bodyId}
              onClick={() => setOpen(isOpen ? null : metric.key)}
              className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_84px_72px_20px_16px] items-center gap-x-2.5 px-3 text-left hover:bg-[rgba(190,160,255,0.04)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_120px_84px_20px_16px] sm:gap-x-4 sm:px-5"
            >
              <span className="text-sm leading-tight text-[var(--text-primary)]">{metric.label}</span>
              <span className="overflow-hidden [&_svg]:max-w-full">
                <Sparkline metric={metric} target={target} />
              </span>
              <span className={cn("whitespace-nowrap text-right font-mono text-[15px] font-semibold tabular-nums", !enough && "text-[var(--text-tertiary)]")}>
                {formatProgressValue(metric, value)}
              </span>
              <ChangeIcon change={change} label={t(`trening.postep.${change}`)} />
              <ChevronDown aria-hidden className={cn("h-4 w-4 text-[var(--text-tertiary)] transition-transform duration-150", !isOpen && "-rotate-90")} />
            </button>
            <div id={bodyId} hidden={!isOpen}>
              {isOpen && (
                <div className="px-3 pb-3 pt-1 sm:px-5">
                  <MatchChart
                    metric={metric}
                    matches={matches}
                    span={span}
                    target={target}
                    before={form.before.enough ? form.before.value : null}
                    now={form.now.enough ? form.now.value : null}
                    nowTone={form.change === "better" || form.change === "worse" ? lineTone(form.change) : undefined}
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
