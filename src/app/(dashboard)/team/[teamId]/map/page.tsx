import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { getTeamContext } from "@/lib/team/load";
import { getOwnMapReport } from "@/lib/team/map-report";
import { mapHref, type RawQuery } from "@/lib/team/map-view";
import { MapPicker } from "@/components/team/map-picker";
import { TeamFrame } from "@/components/team/team-frame";
import { MapAnalysis } from "@/components/team/map-analysis/map-analysis";
import { NoDemos } from "@/components/team/map-analysis/no-demos";
import { loadOpponents } from "@/components/team/map-analysis/opponents";

interface Props {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<RawQuery>;
}

/** /team/[teamId]/map — everything the team itself does on one map. */
export default async function OwnMapPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId } = await params;
  const raw = await searchParams;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();

  const [{ t }, access] = await Promise.all([getT(), loadTeamAccess(prisma, teamId)]);
  const { maps, map, report } = await getOwnMapReport(prisma, ctx, typeof raw.map === "string" ? raw.map : undefined, access.paid ? undefined : access.limits.matches);
  const path = `/team/${teamId}/map`;
  return (
    <TeamFrame
      team={ctx.team}
      active="overview"
      parent={{ href: `/team/${teamId}`, label: t("teamOverview.title") }}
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
          whose="own"
          teamId={teamId}
          opponents={await loadOpponents(report, await prisma.teamRival.findMany({ where: { teamId }, select: { name: true, steamIds: true } }))}
        />
      ) : (
        <NoDemos />
      )}
    </TeamFrame>
  );
}
