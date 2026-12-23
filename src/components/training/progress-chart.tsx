"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { MapThumb } from "@/components/match";
import { useT } from "@/lib/i18n/client";
import { axisRange } from "@/lib/progress/axis";
import type { ChartSpan } from "@/lib/progress/compare";
import { formatProgressValue } from "@/lib/progress/format";
import type { Direction } from "@/lib/progress/metrics";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";

/** One match under the charts; the values come per metric, in the same order. */
export interface ChartMatch {
  matchId: string;
  href: string;
  map: string;
  date: string;
  own: number;
  opp: number;
  result: "W" | "L" | "D";
}

export interface ChartValue {
  v: number | null;
  /** Too few tries in this match to judge it: a hollow dot. */
  few: boolean;
}

export interface ChartMetric {
  /** Metric key, or a finding type when no metric judges the goal. */
  key: string;
  label: string;
  direction: Direction;
  unit: string;
  decimals: number;
  values: ChartValue[];
}

/** Indexes of neighbouring matches with a value; a match without one breaks the line. */
function runs(values: ChartValue[]): number[][] {
  const out: number[][] = [];
  values.forEach((p, i) => {
    if (p.v == null) return;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === i - 1) last.push(i);
    else out.push([i]);
  });
  return out;
}

/**
 * Value → height in %, 0 = top. Up is always better, as on every chart of the
 * app; the range is `axisRange`, so a wobble stays small.
 */
function scaleY(direction: Direction, values: number[], target: number | null) {
  const [lo, hi] = axisRange(values, target);
  const pad = (hi - lo) * 0.14 || Math.max(1, Math.abs(hi) * 0.1);
  return (v: number) => {
    const up = (v - lo + pad) / (hi - lo + 2 * pad);
    return (direction === "lower" ? up : 1 - up) * 100;
  };
}

export function Sparkline({ metric, target }: { metric: ChartMetric; target: number | null }) {
  const present = metric.values.flatMap((p) => (p.v == null ? [] : [p.v]));
  if (present.length === 0) return null;
  const y = scaleY(metric.direction, present, target);
  const n = metric.values.length;
  const at = (i: number) => ({ x: n > 1 ? 4 + (i / (n - 1)) * 112 : 60, y: 2 + y(metric.values[i].v!) * 0.24 });
  return (
    <svg viewBox="0 0 120 28" className="h-7 w-[120px]" aria-hidden>
      {runs(metric.values).map((run) =>
        run.length === 1 ? (
          <circle key={run[0]} cx={at(run[0]).x} cy={at(run[0]).y} r={2} fill="var(--accent)" />
        ) : (
          <polyline
            key={run[0]}
            points={run.map((i) => `${at(i).x.toFixed(1)},${at(i).y.toFixed(1)}`).join(" ")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
        )
      )}
    </svg>
  );
}

/** Pushes the axis labels apart so close values stay readable. */
function spread<T extends { y: number }>(labels: T[], gap: number): T[] {
  const sorted = [...labels].sort((a, b) => a.y - b.y).map((l) => ({ ...l }));
  for (let i = 1; i < sorted.length; i++) sorted[i].y = Math.max(sorted[i].y, sorted[i - 1].y + gap);
  for (let i = sorted.length - 1, max = 95; i >= 0; i--, max -= gap) sorted[i].y = Math.min(sorted[i].y, max);
  return sorted;
}

const PLOT = 132;

/**
 * One metric, match by match, oldest on the left. Every column is a link to
 * that match's report; the bars are the averages of the matches they stand
 * over (`span`), the lime zone is the goal.
 */
export function MatchChart({
  metric,
  matches,
  target = null,
  before = null,
  now = null,
  nowTone = "var(--text-secondary)",
  span,
}: {
  metric: ChartMetric;
  matches: ChartMatch[];
  span: ChartSpan;
  target?: number | null;
  before?: number | null;
  now?: number | null;
  nowTone?: string;
}) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const n = matches.length;
  // On a phone 20 or 30 matches scroll sideways: start at the latest.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [n]);

  const present = metric.values.flatMap((p) => (p.v == null ? [] : [p.v]));
  const marks = [before, now, target].filter((v): v is number => v != null);
  if (present.length === 0) return <p className="py-4 text-sm text-[var(--text-tertiary)]">{t("trening.postep.few")}</p>;
  const y = scaleY(metric.direction, [...present, ...marks], target);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const reached = (v: number) => target != null && (metric.direction === "higher" ? v >= target : v <= target);
  // Three digits fill the column on a phone, so they go without decimals.
  const bare = (v: number | null) => formatProgressValue({ unit: "", decimals: v != null && Math.abs(v) >= 100 ? 0 : metric.decimals }, v);

  const labels = spread(
    [
      ...(before != null ? [{ key: "before", y: y(before), v: before, color: "var(--text-tertiary)" }] : []),
      ...(now != null ? [{ key: "now", y: y(now), v: now, color: nowTone }] : []),
      ...(target != null ? [{ key: "target", y: y(target), v: target, color: "var(--accent-2)" }] : []),
    ],
    13
  );

  return (
    <div className="flex min-w-0">
      {labels.length > 0 && (
        <div aria-hidden className="relative hidden w-16 shrink-0 font-mono text-xs tabular-nums sm:block" style={{ height: PLOT }}>
          {labels.map((l) => (
            <span key={l.key} className="absolute right-3 -translate-y-1/2 whitespace-nowrap" style={{ top: `${l.y}%`, color: l.color }}>
              {formatProgressValue(metric, l.v)}
            </span>
          ))}
        </div>
      )}
      <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
        <ul
          aria-label={t("progress.chartLabel", { metric: metric.label, n })}
          className="relative grid min-w-full"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(32px, 1fr))` }}
        >
          <li aria-hidden className="pointer-events-none absolute inset-x-0 top-0" style={{ height: PLOT }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full [&_*]:[vector-effect:non-scaling-stroke]">
              {target != null && (
                <>
                  <rect x={0} width={100} y={0} height={y(target)} fill="var(--accent-2-muted)" opacity={0.7} />
                  <line x1={0} x2={100} y1={y(target)} y2={y(target)} stroke="var(--accent-2)" strokeWidth={1.5} />
                </>
              )}
              {span.split != null && <line x1={(span.split / n) * 100} x2={(span.split / n) * 100} y1={0} y2={100} stroke="var(--border-hover)" strokeDasharray="3 4" />}
              {before != null && span.before && (
                <line x1={(span.before[0] / n) * 100 + 1} x2={(span.before[1] / n) * 100 - 1} y1={y(before)} y2={y(before)} stroke="var(--text-tertiary)" strokeWidth={3} />
              )}
              {now != null && <line x1={(span.now[0] / n) * 100 + 1} x2={99} y1={y(now)} y2={y(now)} stroke={nowTone} strokeWidth={3} />}
              {runs(metric.values)
                .filter((run) => run.length > 1)
                .map((run) => (
                  <polyline
                    key={run[0]}
                    points={run.map((i) => `${x(i)},${y(metric.values[i].v!)}`).join(" ")}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                  />
                ))}
            </svg>
          </li>
          {matches.map((m, i) => {
            const { v, few } = metric.values[i];
            const value = formatProgressValue(metric, v);
            const color = v != null && reached(v) ? "var(--accent-2)" : "var(--accent)";
            const name = `${mapDisplayName(m.map)} ${m.own}:${m.opp}, ${formatDate(m.date)}: ${v == null || few ? t("trening.postep.few") : value}`;
            return (
              <li key={m.matchId} className="min-w-0">
                <Link
                  href={m.href}
                  title={name}
                  aria-label={name}
                  className="flex flex-col items-center gap-1 rounded-md pb-1 hover:bg-[rgba(190,160,255,0.07)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
                >
                  <span aria-hidden className="relative block w-full" style={{ height: PLOT }}>
                    {v != null && (
                      <span
                        className="absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                        style={{
                          top: `${y(v)}%`,
                          background: few ? "var(--surface-1)" : color,
                          borderColor: few ? color : "var(--surface-1)",
                        }}
                      />
                    )}
                  </span>
                  <MapThumb map={m.map} size="sm" className="mt-1.5 h-7 w-7 rounded-md ![filter:brightness(1.3)]" />
                  <span aria-hidden className={cn("font-mono text-xs font-bold leading-none", m.result === "W" ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>
                    {t(`trening.postep.result${m.result}`)}
                  </span>
                  <span aria-hidden className={cn("font-mono text-xs tabular-nums tracking-tighter sm:tracking-normal", few ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]")}>
                    {bare(v)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
