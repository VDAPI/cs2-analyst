import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { listUserTeams } from "@/lib/team/load";
import { oldScreenTarget } from "@/lib/team/overview";
import { TeamAnalysisView } from "./view";

export const metadata = { title: "Stare foldery — CS2 Analyst" };

/** Private folders or demos from before the team had its own rivals. */
async function hasOldAnalyses(userId: string) {
  const [folders, demos] = await Promise.all([
    prisma.teamFolder.count({ where: { userId, teamId: null } }),
    prisma.demoUpload.count({ where: { userId, kind: "TEAM", deletedAt: null, rivalId: null } }),
  ]);
  return folders + demos > 0;
}

/**
 * /team-analysis — replaced by a team's rivals. Whoever can't move their old
 * folders there keeps this screen; `?all=1` opens it from a folder's path.
 */
export default async function TeamAnalysisPage({ searchParams }: { searchParams: Promise<{ page?: string; map?: string; all?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login?callbackUrl=/team-analysis");
  const { page, map, all } = await searchParams;
  if (!all) {
    const teams = (await listUserTeams(prisma, session.user.id)).map(({ team, role }) => ({ id: team.id, role }));
    const target = oldScreenTarget(teams, await hasOldAnalyses(session.user.id));
    if (target) redirect(target);
  }
  return <TeamAnalysisView folderId={null} page={Number(page) || 1} map={map} />;
}
