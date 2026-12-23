import { getServerSession } from "next-auth";
import { Play } from "lucide-react";
import { ToolScreen } from "@/components/tools/tool-screen";
import { allHeatMatches } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { withoutReplay } from "@/lib/library";

/** The viewer's own and their team's matches, the same list as on /heatmaps. */
export default async function ReplayListPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t }, { page }] = await Promise.all([getServerSession(authOptions), getT(), searchParams]);
  const userId = session?.user?.id;
  return (
    <ToolScreen
      path="/replay"
      title={t("tools.replay.title")}
      icon={Play}
      matches={userId ? await allHeatMatches(prisma, userId) : []}
      page={page}
      closed={{ find: (ids) => withoutReplay(prisma, ids), reason: t("matchList.noReplay") }}
      openLabel={t("tools.replay.open")}
      empty={t("tools.replay.empty")}
      emptyText={t("tools.replay.emptyText")}
    />
  );
}
