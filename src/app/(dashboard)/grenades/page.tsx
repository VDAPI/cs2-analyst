import { getServerSession } from "next-auth";
import { Crosshair } from "lucide-react";
import { MatchRows } from "@/components/maps/utility-matches";
import { Panel, Studio, StudioHeader } from "@/components/studio";
import { ToolEmptyState } from "@/components/tools/tool-match-grid";
import { allHeatMatches } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";

/** The viewer's own and their team's matches, the same list as on /heatmaps. */
export default async function GrenadesListPage() {
  const [session, { t }] = await Promise.all([getServerSession(authOptions), getT()]);
  const userId = session?.user?.id;
  const matches = userId ? await allHeatMatches(prisma, userId) : [];

  if (matches.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold">{t("grenadesView.listTitle")}</h1>
        <ToolEmptyState icon={Crosshair} title={t("grenadesView.noMatches")} text={t("grenadesView.listEmpty")} />
      </div>
    );
  }
  return (
    <Studio>
      <StudioHeader title={t("grenadesView.listTitle")} />
      <Panel id="granaty.lista" title={t("grenadesView.matches")} summary={matches.length}>
        <MatchRows matches={matches} href={(id) => `/grenades/${id}`} />
      </Panel>
    </Studio>
  );
}
