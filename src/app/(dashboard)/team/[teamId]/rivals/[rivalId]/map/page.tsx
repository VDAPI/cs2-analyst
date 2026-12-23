import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { getTeamContext } from "@/lib/team/load";
import { getRivalMapReport } from "@/lib/team/map-report";
import { mapHref, type RawQuery } from "@/lib/team/map-view";
import { MapPicker } from "@/components/team/map-picker";
import { TeamFrame } from "@/components/team/team-frame";
import { MapAnalysis } from "@/components/team/map-analysis/map-analysis";
import { NoDemos } from "@/components/team/map-analysis/no-demos";
import { loadOpponents } from "@/components/team/map-analysis/opponents";

interface Props {
  params: Promise<{ teamId: string; rivalId: string }>;
  searchParams: Promise<RawQuery>;
}

/** /team/[teamId]/rivals/[rivalId]/map — everything a rival does on one map. */
export default async function RivalMapPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId, rivalId } = await params;
  const raw = await searchParams;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();
  const rivals = await prisma.teamRival.findMany({ where: { teamId }, select: { id: true, name: true, steamIds: true } });
  const rival = rivals.find((r) => r.id === rivalId);
  if (!rival) notFound();

  const { t } = await getT();
  const { maps, map, report } = await getRivalMapReport(prisma, ctx, rival, typeof raw.map === "string" ? raw.map : undefined);
  const base = `/team/${teamId}/rivals/${rivalId}`;
  const path = `${base}/map`;
  return (
    <TeamFrame
      team={ctx.team}
      active="rivals"
      parent={{ href: `${base}${map ? `?map=${map}` : ""}`, label: rival.name }}
      title={t("teamMap.title")}
      actions={maps.length > 0 && <MapPicker className="max-sm:hidden" label={t("teamMap.mapsLabel")} items={maps.map((m) => ({ ...m, href: mapHref(path, m.map, raw), active: m.map === map }))} />}
    >
      {report && map ? (
        <MapAnalysis
          report={report}
          map={map}
          maps={maps}
          path={path}
          raw={raw}
          whose="rival"
          teamId={teamId}
          opponents={await loadOpponents(report, [{ name: ctx.team.name, steamIds: ctx.roster }, ...rivals.filter((r) => r.id !== rivalId)])}
        />
      ) : (
        <NoDemos />
      )}
    </TeamFrame>
  );
}
