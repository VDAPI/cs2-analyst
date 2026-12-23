import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminAnalysesList } from "@/components/admin/admin-analyses-list";
import { AnalysesStats } from "@/components/admin/analyses-stats";
import { countAdminUploads, getAdminOverview, getAdminUploads, type AdminUploadFilter } from "@/lib/admin/data";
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
    <div className="space-y-4">
      <PageHeader title={t("admin.tabs.analyses")} />
      <AdminNav failed={counts.failed} />
      <AnalysesStats overview={overview} queue={queue} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("admin.analyses.filter")}>
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={`/admin/analyses?filter=${f.key}`}
              role="tab"
              aria-selected={f.key === filter.key}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors md:min-h-10",
                f.key === filter.key
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-hover)]"
                  : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
              )}
            >
              {t(f.label)}
              {badge[f.key] ? <span className="font-mono text-xs tabular-nums">{badge[f.key]}</span> : null}
            </Link>
          ))}
        </div>
        {rows.some((r) => r.status === "FAILED" || r.stuck) && (
          <p className="text-xs text-[var(--text-tertiary)] md:ml-auto">{t("admin.analyses.limitNote")}</p>
        )}
      </div>

      <AdminAnalysesList rows={rows} emptyTitle={t(filter.empty)} redisOk={queue.ok} />
      {rows.length >= 100 && <p className="text-xs text-[var(--text-tertiary)]">{t("admin.analyses.shown")}</p>}
    </div>
  );
}
