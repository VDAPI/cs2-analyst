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
import { AxisLegend, NumberAxis, StandingTag, standingText } from "./number-axis";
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

/** What a shut numbers panel shows: the weakest number of the match. */
export const numbersSummary = ({ worst }: Numbers, i18n: I18n) =>
  worst[0] && `${nameOfMetric(worst[0].metric, i18n)} ${metricText(worst[0].metric, i18n)}`;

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
}

function Line({ row, i18n, source, crowd, noteOf }: RowProps & { row: NumberRow }) {
  const { t } = i18n;
  const { metric: m, axis, standing, out, situations } = row;
  const name = nameOfMetric(m, i18n);
  const note = noteOf?.(m.key);
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <span className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]">{name}</span>
        {source && situations.length > 0 && (
          <MomentsLink
            keys={situations}
            cause={causeOf(m.type)}
            href={situationHref(source.matchId, source.steamId, situations[0])}
            label={momentsText(situations.length, row.costly, i18n)}
          />
        )}
        {note && <span className="w-full text-[13px] text-[var(--text-tertiary)]">{note}</span>}
      </div>
      <p className="whitespace-nowrap text-right font-mono tabular-nums">
        <span className="mr-2 text-xs text-[var(--text-tertiary)]">{samplesText(m, t)}</span>
        <b className="text-xl font-semibold leading-7">{metricText(m, i18n)}</b>
      </p>
      {/* Fixed place column: every axis of the list is equally long. */}
      <div className={cn("col-span-2 grid gap-x-3 pt-0.5", crowd ? "grid-cols-[minmax(0,1fr)_132px]" : "grid-cols-[minmax(0,1fr)_92px]")}>
        <NumberAxis
          axis={axis}
          crowd={crowd}
          label={`${name}: ${metricText(m, i18n)}, ${standingText(standing, t, crowd)}`}
          format={(v) => normText(v, m.unit, i18n)}
        />
        <StandingTag standing={standing} out={out} t={t} crowd={crowd} className="-mr-1.5 mt-[3px] self-start justify-self-end" />
      </div>
    </li>
  );
}

/** Rows without headings, for the tabs that list every number. */
export function NumberLines({ rows, crowd = false, stacked = false, ...props }: Omit<RowProps, "crowd"> & { rows: NumberRow[]; crowd?: boolean; stacked?: boolean }) {
  return (
    <ul className={cn("grid grid-cols-1 gap-x-12", !stacked && "lg:grid-cols-2")}>
      {rows.map((r) => (
        <Line key={r.metric.key} row={r} crowd={crowd} {...props} />
      ))}
    </ul>
  );
}

/**
 * One player's numbers next to the other players: the weakest and the best
 * three, the rest behind one button. The report shows a match (`source` makes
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
}: {
  numbers: Numbers;
  /** The player, for the legend. */
  name: string;
  i18n: I18n;
  source?: RowProps["source"];
  crowd?: boolean;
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
  const column = (title: string, rows: NumberRow[]) => (
    <section className="min-w-0 px-3 pb-2 pt-4 sm:px-5" aria-label={title}>
      <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{title}</h3>
      <NumberLines rows={rows} stacked {...props} />
    </section>
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        {!anyOut && <p className={cn("text-sm font-medium text-[var(--text-primary)] max-lg:w-full", stacked && "w-full")}>{t(crowd ? "raport.mechanika.numbers.levelCrowd" : "raport.mechanika.numbers.level")}</p>}
        <AxisLegend name={name} crowd={crowd} pro={all.some((r) => r.axis.pro)} t={t} className="flex-1" />
        <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mechanika.numbers.info", { n: MIN_NUMBER_SAMPLES })}</InfoPopover>
      </div>
      <div className={cn("grid grid-cols-1 divide-y divide-[var(--border)]", !stacked && worst.length > 0 && best.length > 0 && "lg:grid-cols-2 lg:divide-x lg:divide-y-0")}>
        {worst.length > 0 && column(t("raport.mechanika.numbers.weakest"), worst)}
        {best.length > 0 && column(t("raport.mechanika.numbers.strongest"), best)}
      </div>
      {rest.length > 0 && (
        <MoreRows label={t("raport.mechanika.numbers.rest")} count={rest.length} preview={rest.map((r) => nameOfMetric(r.metric, i18n)).join(", ")}>
          <div className="border-t border-[var(--border)] px-3 pb-2 pt-1 sm:px-5">
            <NumberLines rows={rest} stacked={stacked} {...props} />
          </div>
        </MoreRows>
      )}
    </div>
  );
}
