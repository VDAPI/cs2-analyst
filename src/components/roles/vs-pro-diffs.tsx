import Link from "next/link";
import { buttonVariants, InfoPopover } from "@/components/ui";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { formatNormValue } from "@/lib/norms/view";
import { diffBars, type VsRow } from "@/lib/roles/vs-pro";
import { cn } from "@/lib/utils/cn";
import { shortMetricLabel } from "./vs-pro-labels";

/** `t` answers a missing key with the key itself: a metric without advice shows none. */
function adviceFor(t: TFunction, metric: string): string | null {
  const key = `vsPro.advice.${metric}` as MessageKey;
  const text = t(key);
  return text === key ? null : text;
}

/**
 * The biggest differences: your value, theirs, and a bar; one short piece of
 * advice waits under (i). Right is always better, whatever the metric's
 * direction; every bar shares one scale (spreads of the norm).
 */
export function VsProDiffs({
  rows,
  themLabel,
  lime,
  empty,
  emptyAction,
  noteOf,
  t,
}: {
  rows: VsRow[];
  themLabel: string;
  /** Pro numbers are lime, a rank's are neutral. */
  lime: boolean;
  empty: string;
  emptyAction?: { href: string; label: string } | null;
  /** Said when a row's norm is wider than the header claims (another pool or every map). */
  noteOf: (row: VsRow) => string | null;
  t: TFunction;
}) {
  const bars = diffBars(rows);
  const tone = lime ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]";
  const line = lime ? "bg-[var(--accent-2)]" : "bg-[var(--text-secondary)]";

  if (rows.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-6 sm:px-5" data-testid="vs-pro-diffs">
        <p className="text-sm text-[var(--text-secondary)]">{empty}</p>
        {emptyAction && (
          <Link href={emptyAction.href} className={buttonVariants({ variant: "cta", size: "sm" })}>
            {emptyAction.label}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div data-testid="vs-pro-diffs">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 text-xs text-[var(--text-tertiary)] sm:px-5">
        <span className="flex min-w-0 items-center gap-x-3 text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" aria-hidden />
            {t("vsPro.you")}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className={`h-3.5 w-[3px] shrink-0 rounded-full ${line}`} aria-hidden />
            <span className="max-w-[7rem] truncate">{themLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className={`h-2 w-4 rounded-full opacity-40 ${line}`} aria-hidden />
            {t("vsPro.diffs.band")}
          </span>
        </span>
        {/* What the axis means, not a verdict: said on a small sample too. Ends where the bars end. */}
        <span className="mr-9 whitespace-nowrap text-[var(--text-secondary)]">{t("vsPro.better")} →</span>
      </div>
      <ol className="divide-y divide-[var(--border)]">
        {rows.map((r, i) => {
          const bar = bars[i];
          const rowNote = noteOf(r);
          const advice = r.verdict === "worse" ? adviceFor(t, r.metric) : null;
          const you = formatNormValue(r.you, r.unit);
          const label = shortMetricLabel(t, r.metric, r.situation);
          return (
            <li key={r.key} className="grid grid-cols-[6.25rem_minmax(0,1fr)_1.5rem] items-center gap-x-3 px-3 py-3.5 sm:grid-cols-[6.75rem_minmax(0,1fr)_1.5rem] sm:px-5">
              <div className="whitespace-nowrap font-mono tabular-nums [word-spacing:-0.35em]">
                <b
                  className={cn(
                    "block text-[28px] font-semibold leading-none tracking-[-0.05em]",
                    r.verdict === "worse" ? "text-[var(--mistake)]" : "text-[var(--text-primary)]"
                  )}
                >
                  {you}
                </b>
                <span className={cn("mt-2 flex items-center gap-1.5 text-sm leading-none", tone)}>
                  <span className={`h-3.5 w-[3px] shrink-0 rounded-full ${line}`} aria-hidden />
                  <span className="sr-only">{themLabel} </span>
                  {formatNormValue(r.them, r.unit)}
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold leading-tight sm:text-[17px]">{label}</h3>
                <div className="relative mt-3 h-2 rounded-full bg-[var(--surface-3)]" aria-hidden>
                  <span
                    className={`absolute inset-y-0 rounded-full opacity-40 ${line}`}
                    style={{ left: `${bar.bandFrom}%`, width: `${Math.max(1, bar.bandTo - bar.bandFrom)}%` }}
                  />
                  <span className={`absolute -top-[3px] h-3.5 w-[3px] -translate-x-1/2 rounded-full ${line}`} style={{ left: `${bar.them}%` }} />
                  <span
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--surface-1)] bg-[var(--accent)] ring-2 ring-[var(--accent-hover)]"
                    style={{ left: `${bar.you}%` }}
                  />
                </div>
              </div>
              {(advice || rowNote) && (
                <InfoPopover label={t("vsPro.diffs.advice", { metric: label })}>
                  {advice && <p>{advice}</p>}
                  {rowNote && <p className="mt-1 text-[var(--text-secondary)]">{rowNote}</p>}
                </InfoPopover>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
