import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { causeOf } from "@/lib/findings/causes";
import { MIN_NUMBER_SAMPLES, type MatchNumbers as Numbers, type NumberMetric, type NumberRow } from "@/lib/findings/numbers";
import { formatMetric, type ReportMetric } from "@/lib/findings/report";
import { situationHref } from "@/lib/findings/situations";
import type { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/format";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/config";
import { formatNormValue } from "@/lib/norms/view";
import { cn } from "@/lib/utils/cn";
import { Amount, AxisLegend, NumberAxis, StandingTag, standingText } from "./number-axis";
import { MoreRows } from "./more-rows";
import { localNumbers } from "./situation-metric";
import { MomentsLink } from "./situation-watch";

type I18n = Pick<Awaited<ReturnType<typeof getT>>, "t" | "locale">;

/** Numbers as the reader writes them. */
export const metricText = (m: Pick<ReportMetric, "value" | "unit">, { locale }: I18n) => localNumbers(formatMetric(m), locale);
export const normText = (v: number, unit: string, { locale }: I18n) => localNumbers(formatNormValue(v, unit), locale);

/** The department's short name of a metric; the catalog's where there is none. */
export const nameOfMetric = (m: Pick<ReportMetric, "key" | "label">, { t }: I18n) => {
  for (const key of [`raport.gora.metric.${m.key}`, `raport.mechanika.metric.${m.key}.name`]) {
    const name = t(key as MessageKey);
    if (name !== key) return name;
  }
  return m.label;
};

/** What a shut numbers panel shows: the number that stands out, the weakest first; else the lowest or highest place. */
export const numbersSummary = ({ worst, best }: Numbers, i18n: I18n) => {
  const row = [...worst, ...best].find((r) => r.out) ?? worst[0] ?? best[0];
  return row && `${nameOfMetric(row.metric, i18n)} ${metricText(row.metric, i18n)}`;
};

/** "24/43" behind a rate, "próby: 29" behind an average; a count is simply one of the match. */
export const samplesText = (m: NumberMetric, t: TFunction) =>
  m.unit === "" ? t("raport.mechanika.inMatch") : m.unit === "%" ? `${Math.round(((m.value ?? 0) * m.samples) / 100)}/${m.samples}` : t("raport.mechanika.samples", { n: m.samples });

/** "2 kosztowne sytuacje", or "3 momenty" when nothing was lost in them. */
export const momentsText = (n: number, costly: boolean, { t, locale }: { t: TFunction; locale: Locale }) =>
  t(`raport.mechanika.${costly ? "costly" : "moments_"}${{ one: "One", few: "Few", many: "Many" }[pluralForm(locale, n)] as "One" | "Few" | "Many"}`, { n });

interface RowProps {
  i18n: I18n;
  /** Null where the situations can't be opened (several matches). */
  source: { matchId: string; steamId: string } | null;
  crowd: boolean;
  /** A short extra line under a name, e.g. the median of the player's rank. */
  noteOf?: (metric: string) => string | null;
  /** Several matches: where a weak number went worst. */
  worstOf?: (metric: string) => { href: string; label: string } | null;
  /** Two lists side by side: every head is two lines high, so their axes stay level when one has a link under its name. */
  paired?: boolean;
}

function Line({ row, i18n, source, crowd, noteOf, worstOf, paired }: RowProps & { row: NumberRow }) {
  const { t } = i18n;
  const { metric: m, axis, standing, out, situations } = row;
  const name = nameOfMetric(m, i18n);
  const note = noteOf?.(m.key);
  const worst = worstOf?.(m.key);
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3">
      <div className={cn("flex min-w-0 flex-wrap items-baseline gap-x-3", paired && "content-center lg:min-h-[52px]")}>
        <span className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]">{name}</span>
        {source && situations.length > 0 && (
          <MomentsLink
            keys={situations}
            cause={causeOf(m.type)}
            href={situationHref(source.matchId, source.steamId, situations[0])}
            label={momentsText(situations.length, row.costly, i18n)}
          />
        )}
        {worst && (
          <Link href={worst.href} className="-my-3 inline-flex min-h-11 items-center gap-0.5 rounded text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]">
            {worst.label}
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </Link>
        )}
        {note && <span className="w-full text-[13px] text-[var(--text-tertiary)]">{note}</span>}
      </div>
      <p className="whitespace-nowrap text-right font-mono tabular-nums">
        <span className="mr-2 text-xs text-[var(--text-tertiary)]">{samplesText(m, t)}</span>
        <b className="text-xl font-semibold leading-7">
          <Amount text={metricText(m, i18n)} />
        </b>
      </p>
      {/* Fixed place column: every axis of the list is equally long. */}
      <div className={cn("col-span-2 grid gap-x-3 pt-0.5", crowd ? "grid-cols-[minmax(0,1fr)_132px]" : "grid-cols-[minmax(0,1fr)_92px]")}>
        <NumberAxis
          axis={axis}
          crowd={crowd}
          label={`${name}: ${metricText(m, i18n)}, ${standingText(standing, t, crowd)}`}
          format={(v) => normText(v, m.unit, i18n)}
        />
        <StandingTag standing={standing} out={out} t={t} crowd={crowd} className="mt-[7px] self-start justify-self-end" />
      </div>
    </li>
  );
}

/** Rows without headings, for the tabs that list every number. */
export function NumberLines({ rows, crowd = false, stacked = false, className, ...props }: Omit<RowProps, "crowd"> & { rows: NumberRow[]; crowd?: boolean; stacked?: boolean; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-1 gap-x-12", !stacked && "lg:grid-cols-2", className)}>
      {rows.map((r) => (
        <Line key={r.metric.key} row={r} crowd={crowd} {...props} />
      ))}
    </ul>
  );
}

/** Up to three rows that have the panel to themselves stand side by side. */
const WIDE = { 1: "", 2: "lg:grid-cols-2", 3: "lg:grid-cols-2 2xl:grid-cols-3" } as const;

/**
 * One player's numbers next to the other players: what is clearly weak and
 * clearly strong, or without that the one nearest each end; the rest behind
 * one button. The report shows a match (`source` makes
 * the numbers lead to their moments), the profile several matches at once
 * (`crowd`: everyone else is one cloud and the place is a share of it).
 */
export function MatchNumbers({
  numbers,
  name,
  i18n,
  source = null,
  crowd = false,
  stacked = false,
  worstOf,
}: {
  numbers: Numbers;
  /** The player, for the legend. */
  name: string;
  i18n: I18n;
  source?: RowProps["source"];
  crowd?: boolean;
  worstOf?: RowProps["worstOf"];
  /** One list under the other, also on a wide screen. */
  stacked?: boolean;
}) {
  const { t } = i18n;
  const { worst, best, rest, anyOut } = numbers;
  const all = [...worst, ...best, ...rest];
  if (all.length === 0) {
    return <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.mechanika.numbers.few")}</p>;
  }
  const props = { i18n, source, crowd };
  const both = worst.length > 0 && best.length > 0;
  const paired = both && !stacked && source != null && [...worst, ...best].some((r) => r.situations.length > 0);
  const column = (side: "worst" | "best") => {
    const rows = side === "worst" ? worst : best;
    if (rows.length === 0) return null;
    // Unmarked, it is only the lowest or highest place, not a weak or a strong number.
    const title = t(`raport.mechanika.numbers.${rows[0].out ? (side === "worst" ? "weakest" : "strongest") : side === "worst" ? "lowest" : "highest"}`);
    return (
      <section className="min-w-0 px-3 pb-2 pt-4 sm:px-5" aria-label={title}>
        <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{title}</h3>
        <NumberLines rows={rows} stacked paired={paired} className={both || stacked ? undefined : WIDE[rows.length as 1 | 2 | 3]} worstOf={side === "worst" ? worstOf : undefined} {...props} />
      </section>
    );
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        {!anyOut && <p className={cn("text-sm font-medium text-[var(--text-primary)] max-lg:w-full", stacked && "w-full")}>{t(crowd ? "raport.mechanika.numbers.levelCrowd" : "raport.mechanika.numbers.level")}</p>}
        <AxisLegend name={name} crowd={crowd} pro={all.some((r) => r.axis.pro)} t={t} className="flex-1" />
        <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mechanika.numbers.info", { n: MIN_NUMBER_SAMPLES })}</InfoPopover>
      </div>
      <div className={cn("grid grid-cols-1 divide-y divide-[var(--border)]", !stacked && both && "lg:grid-cols-2 lg:divide-x lg:divide-y-0")}>
        {column("worst")}
        {column("best")}
      </div>
      {worst.length + best.length === 0 ? (
        <div className="px-3 py-1 sm:px-5">
          <NumberLines rows={rest} stacked={stacked} {...props} />
        </div>
      ) : rest.length > 0 && (
        <MoreRows label={t("raport.mechanika.numbers.rest")} count={rest.length} preview={rest.map((r) => nameOfMetric(r.metric, i18n)).join(", ")}>
          <div className="border-t border-[var(--border)] px-3 pb-2 pt-1 sm:px-5">
            <NumberLines rows={rest} stacked={stacked} {...props} />
          </div>
        </MoreRows>
      )}
    </div>
  );
}
