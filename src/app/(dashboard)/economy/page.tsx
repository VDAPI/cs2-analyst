import { prisma } from "@/lib/db/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { DollarSign } from "lucide-react";
import { ToolEmptyState, ToolMatchGrid } from "@/components/tools/tool-match-grid";

export default async function EconomyListPage() {
  const [session, { t }] = await Promise.all([getServerSession(authOptions), getT()]);
  const userId = session?.user?.id;

  const matches = userId
    ? await prisma.match.findMany({
        where: { upload: { kind: "PLAYER", userId } },
        select: { id: true, map: true, date: true, scoreCT: true, scoreT: true },
        orderBy: { date: "desc" },
      })
    : [];

  return (
    <div className="space-y-6">
      <PageHeader title={t("raport.ekonomia.title")} />
      {matches.length === 0 ? (
        <ToolEmptyState icon={DollarSign} title={t("raport.ekonomia.listEmpty")} text={t("raport.ekonomia.listEmptyText")} />
      ) : (
        <ToolMatchGrid matches={matches} hrefBase="/economy" icon={DollarSign} actionLabel={t("raport.ekonomia.listOpen")} />
      )}
    </div>
  );
}
