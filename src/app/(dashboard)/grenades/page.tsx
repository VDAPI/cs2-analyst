import { getServerSession } from "next-auth";
import { Crosshair } from "lucide-react";
import { ToolScreen } from "@/components/tools/tool-screen";
import { allHeatMatches } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";

/** The viewer's own and their team's matches, the same list as on /heatmaps. */
export default async function GrenadesListPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t }, { page }] = await Promise.all([getServerSession(authOptions), getT(), searchParams]);
  const userId = session?.user?.id;
  return (
    <ToolScreen
      path="/grenades"
      title={t("grenadesView.listTitle")}
      icon={Crosshair}
      matches={userId ? await allHeatMatches(prisma, userId) : []}
      page={page}
      openLabel={t("grenadesView.openMatch")}
      empty={t("grenadesView.noMatches")}
      emptyText={t("grenadesView.listEmpty")}
    />
  );
}
