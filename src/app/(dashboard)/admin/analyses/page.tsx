import Link from "next/link";
import { X } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { HeaderCount } from "@/components/admin/header-count";
import { prisma } from "@/lib/db/prisma";
import { pluralForm } from "@/lib/i18n/translate";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminAnalysesList } from "@/components/admin/admin-analyses-list";
import { AnalysesStats } from "@/components/admin/analyses-stats";
import { ADMIN_UPLOAD_ROWS, countAdminUploads, getAdminOverview, getAdminUploads, type AdminUploadFilter } from "@/lib/admin/data";
import { retryBlock } from "@/lib/admin/issues";
import { getQueueStats } from "@/lib/admin/queue-stats";
import { cn } from "@/lib/utils/cn";
import { requireAdminPage } from "@/lib/admin/session";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";

const FILTERS: { key: AdminUploadFilter; label: MessageKey; empty: MessageKey }[] = [
  { key: "todo", label: "admin.issues.title", empty: "admin.analyses.emptyTodo" },
  { key: "failed", label: "admin.analyses.failed", empty: "admin.analyses.emptyFailed" },
  { key: "all", label: "admin.analyses.all", empty: "admin.analyses.emptyAll" },
];

export default async function AdminAnalysesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; user?: string }>;
}) {
  await requireAdminPage();
  const { t, locale } = await getT();
  const { filter: raw, user: userId } = await searchParams;
  const filter = FILTERS.find((f) => f.key === raw) ?? FILTERS[0];
  const now = new Date();
  const [rows, counts, overview, queue, only] = await Promise.all([
    getAdminUploads(filter.key, userId, now),
    countAdminUploads(userId, now),
    getAdminOverview(now),
    getQueueStats(),
    userId ? prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } }) : null,
  ]);
  const blocked =
    retryBlock(queue, { fromFaceit: false }) ?? retryBlock(queue, { fromFaceit: rows.some((r) => r.retryable && r.fromFaceit && (r.status === "FAILED" || r.stuck)) });
  const badge: Partial<Record<AdminUploadFilter, number>> = { failed: counts.failedAll };

  return (
    <Studio>
      <StudioHeader
        title={t("admin.tabs.analyses")}
        center={
          only ? (
            <HeaderCount n={counts.failedAll} label={t(`admin.analyses.failedCount.${pluralForm(locale, counts.failedAll)}`)} />
          ) : (
            <HeaderCount n={counts.failed} label={t("admin.analyses.toHandle")} tone={counts.failed > 0 ? "mistake" : "good"} />
          )
        }
      />
      <AdminNav failed={counts.failed} />
      <AnalysesStats overview={overview} queue={queue} />

      <div className="flex min-h-14 flex-wrap items-center gap-x-3 max-sm:gap-x-0 border-b border-[var(--border)] px-3 py-1.5 sm:px-5">
        <nav className="flex gap-1.5 max-sm:gap-0" aria-label={t("admin.analyses.filter")}>
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={`/admin/analyses?filter=${f.key}${only ? `&user=${userId}` : ""}`}
              scroll={false}
              aria-current={f.key === filter.key ? "true" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-md:min-h-11 pointer-coarse:min-h-11",
                f.key === filter.key
                  ? "bg-[var(--accent-muted)] text-[var(--accent-hover)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {t(f.label)}
              {badge[f.key] && !only ? <span className="font-mono text-xs tabular-nums">{badge[f.key]}</span> : null}
            </Link>
          ))}
        </nav>
        {rows.some((r) => r.retryable && (r.status === "FAILED" || r.stuck)) && (
          <InfoPopover label={t("admin.analyses.limitInfo")}>{t("admin.analyses.limitNote")}</InfoPopover>
        )}
        {only && (
          <Link
            href={`/admin/analyses?filter=${filter.key}`}
            aria-label={t("admin.analyses.everyone")}
            title={t("admin.analyses.everyone")}
            className="inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg border border-[var(--border-active)] px-2.5 text-[13px] text-[var(--accent-hover)] max-md:min-h-11"
          >
            <span className="truncate">{t("admin.analyses.onlyUser", { name: only.email ?? only.name ?? "" })}</span>
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </Link>
        )}
        {blocked && (
          <Link href="/admin" className="ml-auto inline-flex min-h-11 items-center text-[13px] text-[var(--mistake)] hover:underline max-sm:ml-2.5">
            {t(blocked === "redis" ? "admin.stats.queueDown" : "admin.analyses.workerDown")}
          </Link>
        )}
      </div>

      <AdminAnalysesList rows={rows} emptyTitle={t(filter.empty)} queue={queue} />
      {rows.length >= ADMIN_UPLOAD_ROWS && (
        <p className="border-t border-[var(--divider)] px-3 py-3 text-xs text-[var(--text-tertiary)] sm:px-5">
          {t("admin.analyses.shown")}
        </p>
      )}
    </Studio>
  );
}
