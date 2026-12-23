import { ChevronRight } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { DailyAnalysesChart } from "@/components/charts/lazy-charts";
import { METRIC_DAYS, type AdminOverview } from "@/lib/admin/data";
import { MonoDigits } from "@/components/admin/mono-digits";
import { formatDuration } from "@/lib/admin/metrics";
import type { QueueStats } from "@/lib/admin/queue-stats";
import { pluralForm } from "@/lib/i18n/translate";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";

const QUEUE_LABEL: Record<string, MessageKey> = {
  "demo-parse": "admin.stats.parse",
  "faceit-demo-download": "admin.stats.faceit",
  "steam-demo-download": "admin.stats.steam",
};

const NUM = "font-mono font-semibold tabular-nums text-[var(--text-primary)]";
const H2 = "mb-2 font-display text-base font-semibold text-[var(--text-primary)]";

/** Thirty days in numbers: the daily chart, how long analyses take, and every queue. Folded above the list. */
export async function AnalysesStats({ overview, queue }: { overview: AdminOverview; queue: QueueStats }) {
  const { t, locale } = await getT();
  const { analyses, parse7d, parse30d } = overview;
  const total = analyses.daily.reduce((s, d) => s + d.completed + d.failed + d.pending, 0);

  return (
    <LazyDetails
      data-testid="analyses-stats"
      className="group border-b border-[var(--border)]"
      summary={
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <ChevronRight className="h-4 w-4 text-[var(--accent-hover)] transition-transform group-open:rotate-90" aria-hidden />
            {t("admin.stats.title", { n: METRIC_DAYS })}
          </span>
          <span className="text-[var(--text-tertiary)] max-md:pl-6">
            <span className={NUM}>{total}</span> {t(`admin.stats.count.${pluralForm(locale, total)}`)} · {t("admin.stats.median")}{" "}
            <MonoDigits>{formatDuration(parse30d.p50Ms)}</MonoDigits>
          </span>
        </summary>
      }
    >
      <div className="grid gap-6 border-t border-[var(--divider)] px-3 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0">
          <h2 className={H2}>{t("admin.stats.daily")}</h2>
          <DailyAnalysesChart data={analyses.daily} />
        </section>
        <section>
          <h2 className={H2}>{t("admin.stats.parseTitle")}</h2>
          <dl className="divide-y divide-[var(--divider)] text-sm">
            {[
              { k: t("admin.stats.median7d"), v: formatDuration(parse7d.p50Ms) },
              { k: t("admin.stats.p957d"), v: formatDuration(parse7d.p95Ms) },
              { k: t("admin.stats.avg30d"), v: formatDuration(parse30d.avgMs) },
              { k: t("admin.stats.max30d"), v: formatDuration(parse30d.maxMs) },
              { k: t("admin.stats.measured"), v: parse30d.count },
              { k: t("admin.stats.failed7d"), v: analyses.failed7d },
            ].map((r) => (
              <div key={r.k} className="flex min-h-9 items-center justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{r.k}</dt>
                <dd className={NUM}>{r.v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="min-w-0 lg:col-span-2">
          <h2 className={H2}>{t("admin.stats.queues")}</h2>
          {queue.ok ? (
            <div className="grid gap-4 md:grid-cols-3">
              {queue.queues.map((q) => (
                <div key={q.name} className="min-w-0">
                  <p className="text-sm text-[var(--text-secondary)]">
                    {QUEUE_LABEL[q.name] ? t(QUEUE_LABEL[q.name]) : q.name}
                  </p>
                  <dl className="mt-1 grid grid-cols-4 gap-2 text-xs">
                    {[
                      { k: t("admin.stats.waiting"), v: q.waiting + q.delayed },
                      { k: t("admin.stats.active"), v: q.active },
                      { k: t("admin.stats.errors"), v: q.failed },
                      { k: t("admin.stats.done"), v: q.completed },
                    ].map((c) => (
                      <div key={c.k} className="min-w-0">
                        <dt className="truncate text-[var(--text-tertiary)]">{c.k}</dt>
                        <dd className={`${NUM} text-base`}>{c.v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--mistake)]">{t("admin.stats.queueDown")}</p>
          )}
        </section>
      </div>
    </LazyDetails>
  );
}
