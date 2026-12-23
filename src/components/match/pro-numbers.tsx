import { InfoPopover } from "@/components/ui";
import type { NumberRow } from "@/lib/findings/numbers";
import { formatMetric, type ReportMetric } from "@/lib/findings/report";
import type { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/format";
import { formatNormValue } from "@/lib/norms/view";
import { cn } from "@/lib/utils/cn";
import { localNumbers } from "./situation-metric";

type I18n = Pick<Awaited<ReturnType<typeof getT>>, "t" | "locale">;

/** Numbers as the reader writes them. */
export const metricText = (m: ReportMetric, { locale }: I18n) => localNumbers(formatMetric(m), locale);
export const normText = (v: number, unit: string, { locale }: I18n) => localNumbers(formatNormValue(v, unit), locale);

/** The department's short name of a metric; the catalog's where there is none. */
export const nameOfMetric = (m: ReportMetric, { t }: I18n) => {
  const key = `raport.gora.metric.${m.key}`;
  const name = t(key as MessageKey);
  return name === key ? m.label : name;
};

/** What a shut numbers panel shows: the number farthest from the pros. */
export const numbersSummary = (far: NumberRow[], i18n: I18n) => far[0] && `${nameOfMetric(far[0].metric, i18n)} ${metricText(far[0].metric, i18n)}`;

/** "5/8" for a rate over a handful of tries, "z 40" over more; an average says what the number counts ("próby: 10"). */
const sampleText = (m: ReportMetric, { t }: I18n) => {
  if (m.unit !== "%") return t("raport.mechanika.samples", { n: m.samples });
  return m.samples <= 30 ? `${Math.round(((m.value ?? 0) * m.samples) / 100)}/${m.samples}` : t("raport.gora.numbers.sample", { n: m.samples });
};

/**
 * The numbers farthest from the pro median and the nearest ones, with the
 * tries behind each. The report (one match) and the player profile (the latest
 * matches summed) show the same list, so one match reads the same in both.
 */
export function ProNumbers({ near, far, i18n, stacked = false }: { near: NumberRow[]; far: NumberRow[]; i18n: I18n; /** One list under the other, also on a wide screen. */ stacked?: boolean }) {
  const { t } = i18n;
  if (near.length + far.length === 0) {
    return <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.gora.numbers.few")}</p>;
  }
  const column = (title: string, rows: NumberRow[], info?: string) => (
    <div className="min-w-0 px-3 pb-2 pt-3 sm:px-5">
      <h3 className="flex items-center gap-2 pb-1 text-[13px] font-semibold text-[var(--text-secondary)]">
        {title}
        {info && <InfoPopover label={title}>{info}</InfoPopover>}
      </h3>
      <dl className="divide-y divide-[var(--border)]">
        {rows.map(({ metric: m, pro }) => (
          <div key={m.key} className="flex min-h-11 items-center gap-3 py-1.5">
            <dt className="min-w-0 flex-1 text-sm leading-snug">{nameOfMetric(m, i18n)}</dt>
            <dd className="shrink-0 text-right font-mono tabular-nums">
              <span className="block text-base font-semibold leading-tight">
                {metricText(m, i18n)} <span className="text-xs font-normal text-[var(--text-tertiary)]">{sampleText(m, i18n)}</span>
              </span>
              <span className="block text-xs text-[var(--text-tertiary)]">
                pro {pro.source === "reference" && "≈"}
                {normText(pro.p50, m.unit, i18n)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return (
    <div className={cn("grid grid-cols-1 divide-y divide-[var(--border)]", !stacked && "sm:grid-cols-2 sm:divide-x sm:divide-y-0")}>
      {far.length > 0 && column(t("raport.gora.numbers.far"), far, t("raport.gora.numbers.info"))}
      {near.length > 0 && column(t("raport.gora.numbers.near"), near, far.length === 0 ? t("raport.gora.numbers.info") : undefined)}
    </div>
  );
}
