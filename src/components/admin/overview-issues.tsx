import Link from "next/link";
import { AlertCircle, CreditCard, Hourglass, ListPlus, Server, type LucideIcon } from "lucide-react";
import { buttonVariants, Card } from "@/components/ui";
import { MonoDigits } from "@/components/admin/mono-digits";
import { CheckAgainButton, RetryButton } from "@/components/admin/retry-button";
import { dayOf, failureReason, type AdminIssue, type IssueList } from "@/lib/admin/issues";
import { formatMoney } from "@/lib/billing/prices";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { APP_TIME_ZONE, formatDateTime } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils/cn";

const timeFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

const LOOK: Record<AdminIssue["kind"], { icon: LucideIcon; tone: string }> = {
  redis: { icon: Server, tone: "bg-[var(--mistake)] text-[var(--on-accent)]" },
  worker: { icon: Server, tone: "bg-[var(--mistake)] text-[var(--on-accent)]" },
  queue: { icon: ListPlus, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
  failed: { icon: AlertCircle, tone: "bg-[var(--mistake-muted)] text-[var(--mistake)]" },
  stuck: { icon: Hourglass, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
  overdue: { icon: CreditCard, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
};

/** Buttons keep one width on desktop so their edges line up. */
const ACTION = "shrink-0 max-md:px-3 md:min-w-[108px]";

/** "42 min", "5 h", "3 d". */
function ageLabel(at: Date, now: Date): string {
  const min = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (min < 60) return `${min} min`;
  return min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

function ActionLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant: "secondary" }), ACTION, "text-[var(--text-primary)]")}>
      {label}
    </Link>
  );
}

interface Row {
  title: React.ReactNode;
  /** File names are data: monospace, like in the mock-up. */
  mono?: boolean;
  /** Always shown. */
  detail: React.ReactNode;
  /** Second part: after a dot on desktop, on its own line on a phone. */
  who?: string;
  /** Desktop only. */
  extra?: React.ReactNode;
  action: React.ReactNode;
}

function rowFor(issue: AdminIssue, t: TFunction, now: Date, redisOk: boolean): Row {
  switch (issue.kind) {
    case "redis":
      return {
        title: t("admin.issues.redis"),
        detail: t("admin.issues.redisHint"),
        extra: t("admin.issues.halted"),
        action: <CheckAgainButton variant="secondary" className={cn(ACTION, "text-[var(--text-primary)]")} />,
      };
    case "worker": {
      const parse = issue.worker === "demo-parse";
      return {
        title: t(parse ? "admin.issues.workerParse" : "admin.issues.workerFaceit"),
        detail: t("admin.issues.workerHint"),
        extra: t(parse ? "admin.issues.halted" : "admin.issues.downloadsHalted"),
        action: <CheckAgainButton variant="secondary" className={cn(ACTION, "text-[var(--text-primary)]")} />,
      };
    }
    case "queue":
      return {
        title: t("admin.issues.queue"),
        detail: (
          <MonoDigits>
            {t("admin.issues.queueHint", { waiting: issue.waiting, added: issue.added, finished: issue.finished })}
          </MonoDigits>
        ),
        action: <ActionLink href="/admin/analyses?filter=all" label={t("admin.issues.details")} />,
      };
    case "failed":
    case "stuck": {
      const stuck = issue.kind === "stuck";
      const reason = failureReason(issue.error);
      const day = dayOf(issue.at, now);
      return {
        title: issue.fileName,
        mono: true,
        detail: stuck ? (
          <MonoDigits>{t("admin.issues.stuck", { time: ageLabel(issue.at, now) })}</MonoDigits>
        ) : reason
 ? (
          t(`admin.reason.${reason}`)
        ) : (
          (issue.error ?? t("admin.issues.failed"))
        ),
        extra: stuck ? undefined : (
          <MonoDigits>
            {day === "earlier" ? formatDateTime(issue.at) : `${t(`admin.issues.${day}`)} ${timeFmt.format(issue.at)}`}
          </MonoDigits>
        ),
        who: issue.user,
        action: issue.retryable ? (
          <RetryButton
            id={issue.id}
            variant="secondary"
            disabled={!redisOk}
            title={redisOk ? undefined : t("admin.issues.waitsForRedis")}
            className={cn(ACTION, redisOk ? "text-[var(--text-primary)]" : "border-dashed bg-transparent")}
          />
        ) : (
          <ActionLink
            href={`/admin/analyses?filter=${stuck ? "stuck" : "failed"}#${issue.id}`}
            label={t("admin.issues.details")}
          />
        ),
      };
    }
    case "overdue":
      return {
        title: <MonoDigits>{`${t(issue.plan === "TEAM" ? "admin.subs.team" : "admin.subs.pro")} ${formatMoney(issue.cents)}`}</MonoDigits>,
        detail: t("admin.issues.overdue"),
        who: issue.user,
        action: (
          <ActionLink href={`/admin/users?q=${encodeURIComponent(issue.user)}`} label={t("admin.issues.account")} />
        ),
      };
  }
}

/** What waits for the admin, most urgent first, each with the one button that moves it on. */
export async function OverviewIssues({
  list,
  analyses,
  redisOk,
  now,
}: {
  list: IssueList;
  /** Failed and stuck analyses in all; the list shows the newest. */
  analyses: number;
  redisOk: boolean;
  now: Date;
}) {
  const { t } = await getT();
  const listed = list.issues.filter((i) => i.kind === "failed" || i.kind === "stuck").length;
  return (
    <Card className="flex-1">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">{t("admin.issues.title")}</h2>
        {analyses > listed && (
          <Link
            href="/admin/analyses"
            className="-my-3 inline-flex min-h-11 items-center text-sm text-[var(--accent-hover)] hover:underline"
          >
            {t("admin.issues.more", { n: analyses })}
          </Link>
        )}
      </div>
      <ul>
        {list.issues.map((issue) => {
          const { icon: Icon, tone } = LOOK[issue.kind];
          const row = rowFor(issue, t, now, redisOk);
          return (
            <li
              key={"id" in issue ? issue.id : issue.kind === "worker" ? issue.worker : issue.kind}
              className="flex items-center gap-2.5 border-t border-[var(--divider)] py-[7px] last:pb-0 md:gap-3.5"
            >
              <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg md:h-10 md:w-10", tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[var(--text-primary)]",
                    row.mono ? "truncate font-mono text-[13px] font-medium md:text-sm" : "text-[15px] font-semibold leading-snug"
                  )}
                  title={row.mono ? String(row.title) : undefined}
                >
                  {row.title}
                </p>
                <p className="truncate text-[13px] text-[var(--text-tertiary)]">
                  {row.detail}
                  {row.extra && <span className="max-md:hidden"> · {row.extra}</span>}
                  {row.who && <span className="max-md:hidden"> · {row.who}</span>}
                </p>
                {row.who && <p className="truncate text-[13px] text-[var(--text-tertiary)] md:hidden">{row.who}</p>}
              </div>
              {row.action}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
