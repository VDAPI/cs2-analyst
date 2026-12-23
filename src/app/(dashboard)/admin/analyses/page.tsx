import Link from "next/link";
import { InfoPopover } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminAnalysesList } from "@/components/admin/admin-analyses-list";
import { AnalysesStats } from "@/components/admin/analyses-stats";
import { ADMIN_UPLOAD_ROWS, countAdminUploads, getAdminOverview, getAdminUploads, type AdminUploadFilter } from "@/lib/admin/data";
import { getQueueStats } from "@/lib/admin/queue-stats";
import { cn } from "@/lib/utils/cn";
import { requireAdminPage } from "@/lib/admin/session";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";

const FILTERS: { key: AdminUploadFilter; label: MessageKey; empty: MessageKey }[] = [
  { key: "failed", label: "admin.analyses.failed", empty: "admin.analyses.emptyFailed" },
  { key: "stuck", label: "admin.analyses.stuck", empty: "admin.analyses.emptyStuck" },
  { key: "all", label: "admin.analyses.all", empty: "admin.analyses.emptyAll" },
];

export default async function AdminAnalysesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await requireAdminPage();
  const { t } = await getT();
  const { filter: raw } = await searchParams;
  const filter = FILTERS.find((f) => f.key === raw) ?? FILTERS[0];
  const [rows, counts, overview, queue] = await Promise.all([
    getAdminUploads(filter.key),
    countAdminUploads(),
    getAdminOverview(),
    getQueueStats(),
  ]);
  const badge: Partial<Record<AdminUploadFilter, number>> = { failed: counts.failedAll, stuck: counts.stuck };

  return (
    <Studio>
      <StudioHeader title={t("admin.tabs.analyses")} />
      <AdminNav failed={counts.failed} />
      <AnalysesStats overview={overview} queue={queue} />

      <div className="flex min-h-14 flex-wrap items-center gap-x-3 border-b border-[var(--border)] px-3 py-1.5 sm:px-5">
        <nav className="flex gap-1.5" aria-label={t("admin.analyses.filter")}>
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={`/admin/analyses?filter=${f.key}`}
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
              {badge[f.key] ? <span className="font-mono text-xs tabular-nums">{badge[f.key]}</span> : null}
            </Link>
          ))}
        </nav>
        {rows.some((r) => r.retryable && (r.status === "FAILED" || r.stuck)) && (
          <InfoPopover label={t("admin.analyses.limitInfo")}>{t("admin.analyses.limitNote")}</InfoPopover>
        )}
        {!queue.ok && <p className="ml-auto text-[13px] text-[var(--mistake)]">{t("admin.stats.queueDown")}</p>}
      </div>

      <AdminAnalysesList rows={rows} emptyTitle={t(filter.empty)} redisOk={queue.ok} />
      {rows.length >= ADMIN_UPLOAD_ROWS && (
        <p className="border-t border-[var(--divider)] px-3 py-3 text-xs text-[var(--text-tertiary)] sm:px-5">
          {t("admin.analyses.shown")}
        </p>
      )}
    </Studio>
  );
}
