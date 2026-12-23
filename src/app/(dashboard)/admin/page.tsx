import { Panel, Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { AdminNav } from "@/components/admin/admin-nav";
import { MonoDigits } from "@/components/admin/mono-digits";
import { configSummary, OverviewConfig } from "@/components/admin/overview-config";
import { OverviewIssues } from "@/components/admin/overview-issues";
import { ModeBadge, moneyLabel, OverviewSubscriptions } from "@/components/admin/overview-subscriptions";
import { countAdminUploads, getAdminBilling, getAdminIssues, getAdminOverview, type AdminBilling } from "@/lib/admin/data";
import { dayOf, type IssueList } from "@/lib/admin/issues";
import { formatDuration } from "@/lib/admin/metrics";
import { getQueueStats } from "@/lib/admin/queue-stats";
import { serverConfig } from "@/lib/admin/server-config";
import { requireAdminPage } from "@/lib/admin/session";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { formatShortDate } from "@/lib/utils/formatters";

const FORM = { one: "One", few: "Few", many: "Many" } as const;
const plural = (locale: Locale, n: number) => FORM[pluralForm(locale, n)];

/** The big number: how many things wait for the admin, and since when. */
function IssueCount({ issues, now, t, locale }: { issues: IssueList; now: Date; t: TFunction; locale: Locale }) {
  const calm = issues.total === 0;
  const day = issues.since && dayOf(issues.since, now);
  const hint = calm
    ? t("admin.kpi.calm")
    : !issues.since
      ? t("admin.kpi.now")
      : day === "today"
        ? t("admin.kpi.sinceToday")
        : day === "yesterday"
          ? t("admin.kpi.sinceYesterday")
          : t("admin.kpi.since", { date: formatShortDate(issues.since) });
  return (
    <p className="flex items-center gap-3">
      <span
        className={`font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px] ${calm ? "text-[var(--good)]" : "text-[var(--mistake)]"}`}
      >
        {issues.total}
      </span>
      <span className="leading-tight">
        <b className="block font-display text-base font-semibold sm:text-lg">{t(`admin.kpi.issues${plural(locale, issues.total)}`)}</b>
        <span className="text-[13px] text-[var(--text-secondary)]">
          <MonoDigits>{hint}</MonoDigits>
        </span>
      </span>
    </p>
  );
}

/** "Paying" is only true of live payments; otherwise it is a neutral count with the mode beside it. */
function SubscriptionCount({ billing, t, locale }: { billing: AdminBilling; t: TFunction; locale: Locale }) {
  const live = billing.mode === "live";
  const n = plural(locale, billing.paying);
  return (
    <>
      <span>
        <b className={`font-mono font-semibold tabular-nums ${live && billing.paying > 0 ? "text-[var(--good)]" : "text-[var(--text-primary)]"}`}>
          {billing.paying}
        </b>{" "}
        {t(live ? `admin.kpi.paying${n}` : `admin.kpi.subs${n}`)}
        {/* Narrow: the mode is the badge of the subscriptions panel, the title needs the room. */}
        {!live && (
          <span className="hidden @[45rem]/studio:inline">{` · ${t(billing.mode === "test" ? "admin.kpi.test" : "admin.kpi.stripeOff")}`}</span>
        )}
      </span>
      {billing.overdue > 0 && (
        <span className="text-[var(--warning)]">
          <MonoDigits>{`${billing.overdue} ${t(`admin.kpi.overdue${plural(locale, billing.overdue)}`)}`}</MonoDigits>
        </span>
      )}
    </>
  );
}

function TrafficStat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="min-w-0 border-[var(--border)] px-3 py-3 even:border-l max-sm:nth-[n+3]:border-t sm:px-5 sm:not-first:border-l @[60rem]/studio:odd:border-l-0 @[60rem]/studio:nth-[n+3]:border-t">
      <p className="text-[13px] text-[var(--text-secondary)]">{label}</p>
      <p className="font-mono text-2xl font-semibold leading-snug tabular-nums text-[var(--text-primary)]">{value}</p>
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
  const queue = await getQueueStats();
  const config = serverConfig(process.env, queue.ok);
  const [issues, overview, counts, billing] = await Promise.all([
    getAdminIssues(queue, config.required, now),
    getAdminOverview(now),
    countAdminUploads(now),
    getAdminBilling(now),
  ]);
  const { analyses, users, parse7d } = overview;
  const waiting = queue.ok ? queue.queues.reduce((s, q) => s + q.waiting + q.delayed, 0) : "—";

  const left = (
    <>
      <OverviewIssues list={issues} analyses={counts.failed} redisOk={queue.ok} now={now} />
      <Panel
        id="admin.traffic"
        title={t("admin.traffic.title")}
        className="grow-0!"
        summary={
          <MonoDigits>
            {`${t("admin.traffic.todayCount", { n: analyses.today })} · ${t("admin.traffic.queueCount", { n: waiting })}`}
          </MonoDigits>
        }
        stripSummary={analyses.today}
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 @[60rem]/studio:grid-cols-2">
          <TrafficStat
            label={t("admin.traffic.today")}
            value={analyses.today}
            hint={t("admin.traffic.in7d", { n: analyses.last7d })}
          />
          <TrafficStat
            label={t("admin.traffic.queue")}
            value={waiting}
            // A dead worker is not repeated here: it is already the first thing to do.
            hint={
              queue.ok
                ? t("admin.traffic.active", { n: queue.queues.reduce((s, q) => s + q.active, 0) }) +
                  (queue.workers["demo-parse"] === "up" ? ` · ${t("admin.traffic.workerUp")}` : "")
                : t("admin.traffic.noData")
            }
          />
          <TrafficStat label={t("admin.traffic.parseTime")} value={formatDuration(parse7d.p50Ms)} hint={t("admin.traffic.median7d")} />
          <TrafficStat
            label={t("admin.traffic.accounts")}
            value={users.total}
            hint={t("admin.traffic.in7d", { n: `+${users.new7d}` })}
          />
        </div>
      </Panel>
    </>
  );

  const right = (
    <>
      <Panel
        id="admin.subs"
        title={t("admin.subs.title")}
        className="grow-0!"
        actions={
          <span className="ml-auto">
            <ModeBadge mode={billing.mode} />
          </span>
        }
        summary={
          <>
            <span>{billing.paying}</span>
            <span className="text-[var(--text-secondary)]">{moneyLabel(billing.monthlyCents, locale)}</span>
          </>
        }
      >
        <OverviewSubscriptions billing={billing} />
      </Panel>
      <Panel id="admin.config" title={t("admin.config.title")} {...configSummary(config, t)}>
        <OverviewConfig config={config} />
      </Panel>
    </>
  );

  return (
    <Studio>
      <StudioHeader
        title={t("admin.title")}
        center={<IssueCount issues={issues} now={now} t={t} locale={locale} />}
        meta={<SubscriptionCount billing={billing} t={t} locale={locale} />}
      />
      <AdminNav failed={counts.failed} />
      <StudioColumns
        left={{ panels: ["admin.issues", "admin.traffic"], content: left }}
        right={{ panels: ["admin.subs", "admin.config"], content: right }}
      />
    </Studio>
  );
}
