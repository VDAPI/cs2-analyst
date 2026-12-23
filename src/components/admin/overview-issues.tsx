import Link from "next/link";
import { AlertCircle, CircleCheck, CreditCard, Hourglass, ListPlus, Server, Settings, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/studio";
import { buttonVariants, InfoPopover } from "@/components/ui";
import { MonoDigits } from "@/components/admin/mono-digits";
import { CheckAgainButton, RetryButton } from "@/components/admin/retry-button";
import { dayOf, type AdminIssue, type IssueList } from "@/lib/admin/issues";
import { formatMoney } from "@/lib/billing/prices";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { failureReason } from "@/lib/uploads/failure";
import { APP_TIME_ZONE, formatDateTime } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils/cn";

const timeFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

const LOOK: Record<AdminIssue["kind"], { icon: LucideIcon; tone: string }> = {
  redis: { icon: Server, tone: "bg-[var(--mistake)] text-[var(--on-accent)]" },
  worker: { icon: Server, tone: "bg-[var(--mistake)] text-[var(--on-accent)]" },
  setting: { icon: Settings, tone: "bg-[var(--mistake)] text-[var(--on-accent)]" },
  queue: { icon: ListPlus, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
  failed: { icon: AlertCircle, tone: "bg-[var(--mistake-muted)] text-[var(--mistake)]" },
  stuck: { icon: Hourglass, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
  overdue: { icon: CreditCard, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
};

/** Buttons keep one width on desktop so their edges line up. */
const ACTION = "shrink-0 max-md:px-3 md:min-w-[100px]";

/** Compose services and npm scripts that bring a dead process back. */
const RESTART = {
  redis: ["docker compose restart redis"],
  "demo-parse": ["docker compose restart worker", "npm run worker:parse"],
  "faceit-demo-download": ["docker compose restart worker-faceit", "npm run worker:faceit"],
} as const;

function Restart({ of, t }: { of: keyof typeof RESTART; t: TFunction }) {
  const [docker, npm] = RESTART[of];
  return (
    <InfoPopover label={t("admin.issues.restart")}>
      <span className="block text-[var(--text-secondary)]">{t("admin.issues.restart")}</span>
      <code className="mt-1 block select-all font-mono text-xs">{docker}</code>
      {npm && (
        <>
          <span className="mt-1.5 block text-[var(--text-secondary)]">{t("admin.issues.withoutDocker")}</span>
          <code className="mt-1 block select-all font-mono text-xs">{npm}</code>
        </>
      )}
    </InfoPopover>
  );
}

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
  /** File names are data: monospace. */
  mono?: boolean;
  /** (i) beside the title. */
  info?: React.ReactNode;
  detail: React.ReactNode;
  who?: string;
  action: React.ReactNode;
}

function rowFor(issue: AdminIssue, t: TFunction, now: Date, redisOk: boolean): Row {
  switch (issue.kind) {
    case "redis":
      return {
        title: t("admin.issues.redis"),
        info: <Restart of="redis" t={t} />,
        detail: `${t("admin.issues.redisHint")} · ${t("admin.issues.halted")}`,
        action: <CheckAgainButton variant="secondary" className={cn(ACTION, "text-[var(--text-primary)]")} />,
      };
    case "worker": {
      const parse = issue.worker === "demo-parse";
      return {
        title: t(parse ? "admin.issues.workerParse" : "admin.issues.workerFaceit"),
        info: <Restart of={issue.worker} t={t} />,
        detail: `${t("admin.issues.workerHint")} · ${t(parse ? "admin.issues.halted" : "admin.issues.downloadsHalted")}`,
        action: <CheckAgainButton variant="secondary" className={cn(ACTION, "text-[var(--text-primary)]")} />,
      };
    }
    case "setting":
      return {
        title: t("admin.issues.setting", { name: t(`admin.config.${issue.setting.key === "storage" ? "storageDisk" : issue.setting.key}`) }),
        info: <InfoPopover label={t("admin.config.howTo")}>{t("admin.config.howToNote")}</InfoPopover>,
        detail: <span className="font-mono text-xs">{issue.setting.env.join(", ")}</span>,
        action: <CheckAgainButton variant="secondary" className={cn(ACTION, "text-[var(--text-primary)]")} />,
      };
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
      const day = dayOf(issue.at, now);
      return {
        title: issue.fileName,
        mono: true,
        detail: stuck ? (
          <MonoDigits>{t("admin.issues.stuck", { time: ageLabel(issue.at, now) })}</MonoDigits>
        ) : (
          <>
            {t(`queue.failure.${failureReason(issue.error)}`)}{" "}
            <span className="whitespace-nowrap">
              <MonoDigits>
                {day === "earlier" ? formatDateTime(issue.at) : `${t(`admin.issues.${day}`)} ${timeFmt.format(issue.at)}`}
              </MonoDigits>
            </span>
          </>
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
    <Panel
      className="grow-0!"
      id="admin.issues"
      title={t("admin.issues.title")}
      summary={<span className={list.total ? "text-[var(--mistake)]" : "text-[var(--good)]"}>{list.total}</span>}
      actions={
        analyses > listed && (
          <Link
            href="/admin/analyses"
            className="ml-auto inline-flex min-h-11 items-center text-sm text-[var(--accent-hover)] hover:underline"
          >
            {t("admin.issues.more", { n: analyses })}
          </Link>
        )
      }
    >
      {list.issues.length === 0 && (
        <p className="flex min-h-16 items-center gap-2 px-3 text-sm text-[var(--text-secondary)] sm:px-5">
          <CircleCheck className="h-4 w-4 text-[var(--good)]" aria-hidden />
          {t("admin.issues.none")}
        </p>
      )}
      <ul className="divide-y divide-[var(--divider)]">
        {list.issues.map((issue) => {
          const { icon: Icon, tone } = LOOK[issue.kind];
          const row = rowFor(issue, t, now, redisOk);
          return (
            <li key={issueKey(issue)} className="flex items-center gap-3 px-3 py-2 sm:px-5">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 text-[13px] leading-[18px] text-[var(--text-tertiary)]">
                <div className="flex items-center gap-1 text-[var(--text-primary)]">
                  <p
                    className={row.mono ? "truncate font-mono text-[13px] font-medium" : "text-[15px] font-semibold leading-snug"}
                    title={row.mono ? String(row.title) : undefined}
                  >
                    {row.title}
                  </p>
                  {row.info}
                </div>
                <p>{row.detail}</p>
                {row.who && <p className="truncate">{row.who}</p>}
              </div>
              {row.action}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function issueKey(issue: AdminIssue): string {
  if ("id" in issue) return issue.id;
  if (issue.kind === "worker") return issue.worker;
  return issue.kind === "setting" ? issue.setting.key : issue.kind;
}
