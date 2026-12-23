import { getServerSession } from "next-auth";
import { Crosshair } from "lucide-react";
import { ToolEmptyState, ToolMatchGrid } from "@/components/tools/tool-match-grid";
import { PageHeader } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";

export default async function GrenadesListPage() {
  const session = await getServerSession(authOptions);
  const { t } = await getT();
  const userId = session?.user?.id;

  const matches = userId
    ? await prisma.match.findMany({
        where: { upload: { kind: "PLAYER", userId, deletedAt: null } },
        select: { id: true, map: true, date: true, scoreCT: true, scoreT: true },
        orderBy: { date: "desc" },
      })
    : [];

  return (
    <div className="space-y-6">
      <PageHeader title={t("grenadesView.listTitle")} />
      {matches.length === 0 ? (
        <ToolEmptyState icon={Crosshair} title={t("grenadesView.noMatches")} text={t("grenadesView.listEmpty")} />
      ) : (
        <ToolMatchGrid matches={matches} hrefBase="/grenades" icon={Crosshair} actionLabel={t("grenadesView.open")} />
      )}
    </div>
  );
}
