import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { EmptyState, PageHeader } from "@/components/ui";
import { PublicShell } from "@/components/share/public-shell";
import { reportClipContext } from "@/lib/findings/player-report";
import { getDemoMatchId } from "@/lib/demo/demo-match";
import { ReportBody } from "@/app/(dashboard)/report/[matchId]/report-body";
import { REPORT_MATCH_SELECT, asReportTab, loadReport } from "@/app/(dashboard)/report/[matchId]/report-data";

// The example can change (admin pick, new pro demo): never prerendered.
export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ player?: string; tab?: string; s?: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    title: t("onboarding.demo.metaTitle"),
    description: t("onboarding.demo.metaDescription"),
  };
}

/**
 * The public example analysis (S21): the full report of one match (an admin
 * pick or the newest pro demo) for anyone, without an account. Read-only like
 * a share link; clips read the match's replay data through `getMatchAccess`.
 */
export default async function DemoPage({ searchParams }: Props) {
  const { player, tab, s } = await searchParams;
  const i18n = await getT();
  const { t } = i18n;
  const matchId = await getDemoMatchId(prisma);
  const match = matchId
    ? await prisma.match.findUnique({
        where: { id: matchId },
        select: { ...REPORT_MATCH_SELECT, upload: { select: { pro: true, proLabel: true } } },
      })
    : null;

  // By default the player with the most to fix: the fullest example of a report.
  const report = match ? await loadReport(prisma, match, [player]) : null;

  if (!match || !report) {
    return (
      <PublicShell>
        <PageHeader eyebrow={t("onboarding.demo.eyebrow")} title={t("onboarding.demo.title")} />
        <EmptyState
          icon={ClipboardCheck}
          title={t("onboarding.demo.emptyTitle")}
          description={t("onboarding.demo.emptyBody")}
        />
      </PublicShell>
    );
  }

  const ctx = reportClipContext(match.id, match.map, null, true);

  return (
    <PublicShell>
      <PageHeader
        eyebrow={t("onboarding.demo.eyebrow")}
        title={t("onboarding.demo.title")}
        description={
          <>
            {match.upload?.pro && <>{match.upload.proLabel ?? t("onboarding.demo.proMatch")}. </>}
            {t("onboarding.demo.readOnly")}
          </>
        }
      />
      <ReportBody
        report={report}
        tab={asReportTab(tab)}
        situation={s ?? null}
        ctx={ctx}
        base="/demo"
        tour={{ context: "demo", autoStart: true, persist: false }}
        as="h2"
        i18n={i18n}
      />
    </PublicShell>
  );
}
