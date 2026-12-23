import Link from "next/link";
import { AlertCircle, CheckCircle, FileText, Hourglass } from "lucide-react";
import { Badge, EmptyState, InfoPopover, type BadgeProps } from "@/components/ui";
import { RetryButton } from "@/components/admin/retry-button";
import { MapThumb, SourceBadge } from "@/components/match";
import { formatDateTime } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { MonoDigits } from "./mono-digits";
import { failureLine } from "./failure-line";
import { retryBlock } from "@/lib/admin/issues";
import type { QueueStats } from "@/lib/admin/queue-stats";
import { ageLabel, formatDuration } from "@/lib/admin/metrics";
import { cn } from "@/lib/utils/cn";
import { getT } from "@/lib/i18n/server";
import { failureReason, needsNewFile } from "@/lib/uploads/failure";
import type { AdminUploadRow } from "@/lib/admin/data";
import type { ParseStatus } from "@prisma/client";

const STATUS_BADGE: Record<Exclude<ParseStatus, "FAILED">, NonNullable<BadgeProps["variant"]>> = {
  QUEUED: "neutral",
  DOWNLOADING: "default",
  PARSING: "default",
  COMPLETED: "success",
};

/** The same tiles as on the overview. */
const LOOK = {
  failed: { icon: AlertCircle, tone: "bg-[var(--mistake-muted)] text-[var(--mistake)]" },
  stuck: { icon: Hourglass, tone: "bg-[var(--warning-muted)] text-[var(--warning)]" },
  other: { icon: FileText, tone: "bg-[var(--surface-3)] text-[var(--text-tertiary)]" },
};

const NUM = "font-mono tabular-nums";

/** Failed / stuck / recent analyses of every player, with a retry button. */
export async function AdminAnalysesList({
  rows,
  emptyTitle,
  queue,
}: {
  rows: AdminUploadRow[];
  emptyTitle: string;
  /** A retry only queues a job, so it has to wait for what is down. */
  queue: QueueStats;
}) {
  const { t } = await getT();
  const now = new Date();

  if (rows.length === 0) {
    return <EmptyState icon={CheckCircle} title={emptyTitle} className="rounded-none border-0 bg-transparent shadow-none" />;
  }

  return (
    <ul className="divide-y divide-[var(--divider)]">
      {rows.map((r) => {
        const failure = r.status === "FAILED" ? failureReason(r.error) : null;
        const look = r.status === "FAILED" ? LOOK.failed : r.stuck ? LOOK.stuck : LOOK.other;
        const added = formatDateTime(r.createdAt);
        const changed = formatDateTime(r.updatedAt);
        return (
          <li
            key={r.id}
            id={r.id}
            className="flex min-h-[62px] scroll-mt-4 items-center gap-3 px-3 py-2 target:bg-[var(--accent-muted)] sm:px-5"
          >
            {r.map ? (
              <MapThumb map={r.map} size="sm" />
            ) : (
              <span
                aria-hidden
                className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", look.tone)}
              >
                <look.icon className="h-[18px] w-[18px]" />
              </span>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 leading-[22px]">
                {r.map ? (
                  <>
                    <p className="text-[15px] font-semibold text-[var(--text-primary)]">{mapDisplayName(r.map)}</p>
                    <p className="min-w-0 truncate font-mono text-xs text-[var(--text-tertiary)]" title={r.fileName}>
                      {r.fileName}
                    </p>
                  </>
                ) : (
                  <p className="min-w-0 truncate font-mono text-sm font-medium text-[var(--text-primary)]" title={r.fileName}>
                    {r.fileName}
                  </p>
                )}
                <SourceBadge source={r.source} />
                {r.status !== "FAILED" && !r.stuck && <Badge variant={STATUS_BADGE[r.status]}>{t(`admin.analyses.status.${r.status}`)}</Badge>}
                {r.stuck && (
                  <Badge variant="warning">
                    <Hourglass className="h-3.5 w-3.5" aria-hidden />
                    <MonoDigits>{t("admin.issues.stuck", { time: ageLabel(new Date(r.updatedAt), now) })}</MonoDigits>
                  </Badge>
                )}
                {r.retries > 0 && (
                  <Badge variant="neutral">
                    {t("admin.analyses.retried")} <span className={NUM}>{r.retries}×</span>
                  </Badge>
                )}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-[13px] leading-5 text-[var(--text-tertiary)]">
                {failure && (
                  <span className="text-[var(--mistake)]">
                    {failureLine(t, r.error)}
                    {r.error && (
                      <InfoPopover label={t("admin.analyses.rawError")} className="-my-1 ml-0.5">
                        <span className="block max-h-60 select-all overflow-y-auto break-words font-mono text-xs">{r.error}</span>
                      </InfoPopover>
                    )}
                  </span>
                )}
                <Link
                  href={`/admin/users?q=${encodeURIComponent(r.user.label)}`}
                  className="relative min-w-0 break-all text-[var(--text-secondary)] after:absolute after:-inset-x-1 after:-inset-y-3 hover:text-[var(--text-primary)] hover:underline"
                >
                  {r.user.label}
                </Link>
                {added === changed ? (
                  <span>
                    <MonoDigits>{added}</MonoDigits>
                  </span>
                ) : (
                  <span>
                    {t("admin.analyses.added")} <MonoDigits>{added}</MonoDigits> · {t("admin.analyses.changed")}{" "}
                    <MonoDigits>{changed}</MonoDigits>
                  </span>
                )}
                {r.parseMs != null && (
                  <span>
                    {t("admin.analyses.parsing")} <MonoDigits>{formatDuration(r.parseMs)}</MonoDigits>
                  </span>
                )}
              </div>
            </div>

            {r.matchId && r.status === "COMPLETED" && (
              <Link
                href={`/matches/${r.matchId}`}
                className="inline-flex h-10 shrink-0 items-center rounded-lg px-2 text-sm text-[var(--accent-hover)] hover:underline max-md:h-11"
              >
                {t("admin.analyses.report")}
              </Link>
            )}
            {(r.status === "FAILED" || r.stuck) &&
              (r.retryable ? (
                <RetryButton
                  id={r.id}
                  icon
                  variant="secondary"
                  disabled={retryBlock(queue, r) != null}
                  className="shrink-0 text-[var(--text-primary)] max-md:px-3"
                />
              ) : (
                // With a bad file the reason already says it: the player needs another one.
                (!failure || !needsNewFile(failure)) && (
                  <span className="flex shrink-0 items-center gap-1 text-[13px] text-[var(--text-tertiary)]">
                    {t("admin.analyses.noFileShort")}
                    <InfoPopover label={t("admin.analyses.noFileShort")}>
                      {t(r.source === "FACEIT" ? "admin.analyses.noFileFaceit" : "admin.analyses.noFile")}
                    </InfoPopover>
                  </span>
                )
              ))}
          </li>
        );
      })}
    </ul>
  );
}
