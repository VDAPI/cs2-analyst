import { getServerSession } from "next-auth";
import { ClipboardCheck } from "lucide-react";
import { ToolScreen } from "@/components/tools/tool-screen";
import { allHeatMatches } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";

/** The viewer's own matches: a report opens only for the uploader. */
export default async function ReportListPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t }, { page }] = await Promise.all([getServerSession(authOptions), getT(), searchParams]);
  const userId = session?.user?.id;
  return (
    <ToolScreen
      path="/report"
      title={t("tools.report.title")}
      icon={ClipboardCheck}
      matches={userId ? await allHeatMatches(prisma, userId, { ownOnly: true }) : []}
      page={page}
      openLabel={t("tools.report.open")}
      empty={t("tools.report.empty")}
      emptyText={t("tools.report.emptyText")}
    />
  );
}
