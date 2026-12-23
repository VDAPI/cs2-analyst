import Link from "next/link";
import { AlertCircle, CheckCircle, Clock, FileText, Hourglass } from "lucide-react";
import { Badge, Card, EmptyState, type BadgeProps } from "@/components/ui";
import { RetryButton } from "@/components/admin/retry-button";
import { MapThumb, SourceBadge } from "@/components/match";
import { formatDateTime } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { formatDuration } from "@/lib/admin/metrics";
import { getT } from "@/lib/i18n/server";
import type { AdminUploadRow } from "@/lib/admin/data";
import type { ParseStatus } from "@prisma/client";

const STATUS_BADGE: Record<ParseStatus, NonNullable<BadgeProps["variant"]>> = {
  QUEUED: "neutral",
  DOWNLOADING: "default",
  PARSING: "default",
  COMPLETED: "success",
  FAILED: "error",
};

function borderFor(row: AdminUploadRow) {
  if (row.status === "FAILED") return "var(--mistake)";
  if (row.stuck) return "var(--warning)";
  if (row.status === "COMPLETED") return "var(--good)";
  return "var(--accent)";
}

/** Failed / stuck / recent analyses of every player, with a retry button. */
export async function AdminAnalysesList({
  rows,
  emptyTitle,
  redisOk,
}: {
  rows: AdminUploadRow[];
  emptyTitle: string;
  /** A retry only queues a job, so it has to wait while the queue is down. */
  redisOk: boolean;
}) {
  const { t } = await getT();

  if (rows.length === 0) {
    return <EmptyState icon={CheckCircle} title={emptyTitle} />;
  }

  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const canRetry = (r.status === "FAILED" || r.stuck) && r.retryable;
        return (
          <Card
            key={r.id}
            id={r.id}
            className="scroll-mt-4 border-l-[3px] p-3 target:border-[var(--border-active)] sm:p-4"
            style={{ borderLeftColor: borderFor(r) }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                {r.map ? (
                  <MapThumb map={r.map} size="sm" />
                ) : (
                  <div
                    aria-hidden
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                  >
                    <FileText className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="font-display font-semibold text-[var(--text-primary)]">
                      {r.map ? mapDisplayName(r.map) : t("admin.analyses.demo")}
                    </p>
                    <SourceBadge source={r.source} />
                    <Badge variant={STATUS_BADGE[r.status]}>
                      {r.status === "FAILED" ? (
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <Clock className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {t(`admin.analyses.status.${r.status}`)}
                    </Badge>
                    {r.stuck && (
                      <Badge variant="warning">
                        <Hourglass className="h-3.5 w-3.5" aria-hidden />
                        {t("admin.analyses.stuckBadge")}
                      </Badge>
                    )}
                    {r.retries > 0 && (
                      <Badge variant="neutral">
                        {t("admin.analyses.retried")} <span className="font-mono tabular-nums">{r.retries}×</span>
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 break-all text-xs text-[var(--text-secondary)]">
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(r.user.label)}`}
                      className="text-[var(--accent-hover)] hover:underline"
                    >
                      {r.user.label}
                    </Link>
                    <span aria-hidden> · </span>
                    {r.fileName}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                    {t("admin.analyses.added")} <span className="font-mono tabular-nums">{formatDateTime(r.createdAt)}</span>
                    <span aria-hidden> · </span>
                    {t("admin.analyses.changed")} <span className="font-mono tabular-nums">{formatDateTime(r.updatedAt)}</span>
                    {r.parseMs != null && (
                      <>
                        <span aria-hidden> · </span>
                        {t("admin.analyses.parsing")} <span className="font-mono tabular-nums">{formatDuration(r.parseMs)}</span>
                      </>
                    )}
                  </p>
                  {r.error && r.status !== "COMPLETED" && (
                    <p className="mt-1.5 break-words rounded-md bg-[var(--mistake-muted)] px-2 py-1 font-mono text-xs text-[var(--mistake)]">
                      {r.error}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                {r.matchId && r.status === "COMPLETED" && (
                  <Link
                    href={`/matches/${r.matchId}`}
                    className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-[var(--text-secondary)] max-md:h-11 hover:bg-[rgba(190,160,255,0.06)]"
                  >
                    {t("admin.analyses.report")}
                  </Link>
                )}
                {(r.status === "FAILED" || r.stuck) &&
                  (canRetry ? (
                    <RetryButton
                      id={r.id}
                      icon
                      disabled={!redisOk}
                      title={redisOk ? undefined : t("admin.issues.waitsForRedis")}
                      className="max-sm:w-full"
                    />
                  ) : (
                    <p className="max-w-[16rem] text-xs text-[var(--text-tertiary)]">
                      {r.source === "FACEIT"
                        ? t("admin.analyses.noFileFaceit")
                        : t("admin.analyses.noFile")}
                    </p>
                  ))}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
