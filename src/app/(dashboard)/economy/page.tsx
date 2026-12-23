import { getServerSession } from "next-auth";
import { DollarSign } from "lucide-react";
import { ToolScreen } from "@/components/tools/tool-screen";
import { allHeatMatches } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";

/** The viewer's own matches: the economy screen opens only for the uploader. */
export default async function EconomyListPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t }, { page }] = await Promise.all([getServerSession(authOptions), getT(), searchParams]);
  const userId = session?.user?.id;
  return (
    <ToolScreen
      path="/economy"
      title={t("raport.ekonomia.title")}
      icon={DollarSign}
      matches={userId ? await allHeatMatches(prisma, userId, { ownOnly: true }) : []}
      page={page}
      openLabel={t("raport.ekonomia.listOpen")}
      empty={t("raport.ekonomia.listEmpty")}
      emptyText={t("raport.ekonomia.listEmptyText")}
    />
  );
}
