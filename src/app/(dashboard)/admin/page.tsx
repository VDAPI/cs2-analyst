import { Card, PageHeader } from "@/components/ui";
import { AdminNav } from "@/components/admin/admin-nav";
import { MonoDigits } from "@/components/admin/mono-digits";
import { OverviewConfig } from "@/components/admin/overview-config";
import { OverviewIssues } from "@/components/admin/overview-issues";
import { OverviewSubscriptions } from "@/components/admin/overview-subscriptions";
import { countAdminUploads, getAdminBilling, getAdminIssues, getAdminOverview } from "@/lib/admin/data";
import { dayOf } from "@/lib/admin/issues";
import { formatDuration } from "@/lib/admin/metrics";
import { getQueueStats } from "@/lib/admin/queue-stats";
import { serverConfig } from "@/lib/admin/server-config";
import { requireAdminPage } from "@/lib/admin/session";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { formatShortDate } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils/cn";

/** Up to this many issues leave room for the traffic card beside the subscriptions. */
const SHORT_LIST = 2;

const FORM = { one: "One", few: "Few", many: "Many" } as const;

/** One of the three numbers the admin reads first. */
function Kpi({ value, label, hint, color }: { value: string | number; label: string; hint: React.ReactNode; color: string }) {
  return (
    <Card className="border-t-[3px] p-2.5 md:flex md:items-center md:gap-3.5 md:px-5 md:py-3.5" style={{ borderTopColor: color }}>
      <p className="font-mono text-[28px] font-semibold leading-none tracking-tight tabular-nums md:text-[44px]" style={{ color }}>
        {value}
      </p>
      <div className="min-w-0 max-md:mt-1">
        <h2 className="text-[13px] font-medium leading-snug text-[var(--text-primary)] max-md:font-sans! max-md:tracking-normal! md:text-[19px] md:font-semibold">
          {label}
        </h2>
        <p className="whitespace-nowrap text-[11px] leading-4 text-[var(--text-tertiary)] md:text-[13px]">{hint}</p>
      </div>
    </Card>
  );
}

function TrafficStat({ label, value, hint, calm }: { label: string; value: string | number; hint: string; calm: boolean }) {
  return (
    <div className={cn("border-[var(--border)] pr-3 even:border-l even:pl-4", !calm && "md:border-l md:px-5 md:first:border-l-0 md:first:pl-0")}>
      <p className="text-[13px] text-[var(--text-secondary)]">{label}</p>
      <p className={cn("font-mono text-2xl font-semibold leading-snug tabular-nums text-[var(--text-primary)]", calm && "md:text-[34px]")}>
        {value}
      </p>
      <p className="text-[13px] text-[var(--text-tertiary)]">
        <MonoDigits>{hint}</MonoDigits>
      </p>
    </div>
  );
}

export default async function AdminOverviewPage() {
  await requireAdminPage();
  const { t, locale } = await getT();
  const now = new Date();
  const queueStats = getQueueStats();
  const [queue, issues, overview, counts, billing] = await Promise.all([
    queueStats,
    queueStats.then((q) => getAdminIssues(q, now)),
    getAdminOverview(now),
    countAdminUploads(now),
    getAdminBilling(now),
  ]);
  const config = serverConfig(process.env, queue.ok);

  const plural = (n: number) => FORM[pluralForm(locale, n)];
  const calm = issues.total === 0;
  const issueDay = issues.since && dayOf(issues.since, now);
  const issuesHint = calm
    ? t("admin.kpi.calm")
    : !issues.since
      ? t("admin.kpi.now")
      : issueDay === "today"
        ? t("admin.kpi.sinceToday")
        : issueDay === "yesterday"
          ? t("admin.kpi.sinceYesterday")
          : t("admin.kpi.since", { date: formatShortDate(issues.since) });

  const requiredOn = config.required.filter((s) => s.on).length;
  const optionalOn = config.optional.filter((s) => s.on).length;
  const requiredOk = requiredOn === config.required.length;

  const { analyses, users, parse7d } = overview;

  // Beside the subscriptions while there is room: alone on a calm day, under a
  // short list; under a long list it becomes a strip across the page.
  const strip = issues.issues.length > SHORT_LIST;
  const traffic = (
    <Card className={cn("flex flex-[2] flex-col", strip && "lg:col-span-2")}>
      <h2 className="mb-3 font-display text-lg font-semibold text-[var(--text-primary)]">{t("admin.traffic.title")}</h2>
      <div className={cn("grid flex-1 grid-cols-2 content-evenly gap-y-4", calm ? "md:gap-y-6" : "md:grid-cols-4")}>
        <TrafficStat
          calm={calm}
          label={t("admin.traffic.today")}
          value={analyses.today}
          hint={t("admin.traffic.in7d", { n: analyses.last7d })}
        />
        <TrafficStat
          calm={calm}
          label={t("admin.traffic.queue")}
          value={queue.ok ? queue.queues.reduce((s, q) => s + q.waiting + q.delayed, 0) : "—"}
          // A dead worker is not repeated here: it is already the first thing to do.
          hint={
            queue.ok
              ? t("admin.traffic.active", { n: queue.queues.reduce((s, q) => s + q.active, 0) }) +
                (queue.workers["demo-parse"] === "up" ? ` · ${t("admin.traffic.workerUp")}` : "")
              : t("admin.traffic.noData")
          }
        />
        <TrafficStat
          calm={calm}
          label={t("admin.traffic.parseTime")}
          value={formatDuration(parse7d.p50Ms)}
          hint={t("admin.traffic.median7d")}
        />
        <TrafficStat
          calm={calm}
          label={t("admin.traffic.accounts")}
          value={users.total}
          hint={t("admin.traffic.in7d", { n: `+${users.new7d}` })}
        />
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      <PageHeader title={t("admin.title")} />
      <AdminNav failed={counts.failed} />

      <div className="grid grid-cols-3 gap-2 md:gap-4">
        <Kpi
          value={issues.total}
          label={t(`admin.kpi.issues${plural(issues.total)}`)}
          hint={<MonoDigits>{issuesHint}</MonoDigits>}
          color={calm ? "var(--good)" : "var(--mistake)"}
        />
        <Kpi
          value={billing.paying}
          label={t(`admin.kpi.paying${plural(billing.paying)}`)}
          hint={
            billing.overdue > 0 ? (
              <span className="text-[var(--warning)]">
                <MonoDigits>{`${billing.overdue} ${t(`admin.kpi.overdue${plural(billing.overdue)}`)}`}</MonoDigits>
              </span>
            ) : billing.mode === "off" && billing.paying === 0 ? (
              t("admin.kpi.stripeOff")
            ) : (
              <MonoDigits>{`+${billing.new30d} ${t("admin.kpi.new30d")}`}</MonoDigits>
            )
          }
          color={billing.overdue > 0 ? "var(--warning)" : billing.paying > 0 ? "var(--good)" : "var(--text-secondary)"}
        />
        <Kpi
          value={`${optionalOn}/${config.optional.length}`}
          label={t("admin.kpi.settings")}
          hint={
            <span className={requiredOk ? undefined : "text-[var(--mistake)]"}>
              <MonoDigits>{`${t("admin.kpi.required")} ${requiredOn}/${config.required.length}`}</MonoDigits>
            </span>
          }
          color={!requiredOk ? "var(--mistake)" : optionalOn > 0 ? "var(--good)" : "var(--text-secondary)"}
        />
      </div>

      <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_332px]">
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          {!calm && <OverviewIssues list={issues} analyses={counts.failed} redisOk={queue.ok} now={now} />}
          {!strip && traffic}
        </div>
        <OverviewSubscriptions billing={billing} />
        {strip && traffic}
        <OverviewConfig config={config} />
      </div>
    </div>
  );
}
