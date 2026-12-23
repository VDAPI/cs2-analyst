import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { findTeamMatches, getTeamContext, type TeamContext } from "@/lib/team/load";
import { findSameRival, loadRivalDemos, type RivalDemosState } from "@/lib/team/rival-demos";
import { countOldDemos } from "@/lib/team/rival-import";
import { loadRivalList } from "@/lib/team/rival-list";
import { canManageRivals } from "@/lib/team/roster";
import { PanelGroup } from "@/components/studio";
import { TeamFrame } from "@/components/team/team-frame";
import { OldFolders } from "@/components/team/rivals/old-folders";
import { RivalAdd, type RivalCandidate } from "@/components/team/rivals/rival-add";
import { RivalDrop } from "@/components/team/rivals/rival-drop";
import { RivalList } from "@/components/team/rivals/rival-list";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** Queues opened at once; the rest are one click away in the list. */
const MAX_QUEUES = 5;

/** Lineups a rival can be made of without uploading: whoever played us, and both sides of the user's other demos. New teams only, each once. */
async function rivalCandidates(ctx: TeamContext, userId: string): Promise<{ fromTeam: RivalCandidate[]; fromLibrary: RivalCandidate[] }> {
  const ours = await findTeamMatches(prisma, ctx, 15);
  const sideOf = new Map(ours.map((m) => [m.id, m.teamSide]));
  const select = { id: true, map: true, date: true, players: { select: { steamId: true, name: true, team: true } } } as const;
  const [team, library, rivals] = await Promise.all([
    prisma.match.findMany({ where: { id: { in: [...sideOf.keys()] } }, orderBy: { date: "desc" }, select }),
    prisma.match.findMany({
      where: { id: { notIn: [...sideOf.keys()] }, upload: { userId, deletedAt: null, pro: false, status: "COMPLETED" } },
      orderBy: { date: "desc" },
      take: 20,
      select,
    }),
    prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { steamIds: true } }),
  ]);
  const seen = [...rivals];
  const candidate = (m: (typeof team)[number], side: "CT" | "T"): RivalCandidate[] => {
    const players = m.players.filter((p) => p.team === side);
    const steamIds = players.map((p) => p.steamId);
    if (findSameRival(steamIds, seen)) return [];
    seen.push({ steamIds });
    return [{ matchId: m.id, side, map: m.map, date: m.date.toISOString(), names: players.map((p) => p.name) }];
  };
  return {
    fromTeam: team.flatMap((m) => candidate(m, sideOf.get(m.id) === "CT" ? "T" : "CT")),
    fromLibrary: library.flatMap((m) => [...candidate(m, "CT"), ...candidate(m, "T")]),
  };
}

/** /team/[teamId]/rivals — drop a rival's demos, watch them turn into a prep sheet, every rival in groups. */
export default async function RivalsPage({ params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const { teamId } = await params;
  const { t, locale } = await getT();
  const ctx = await getTeamContext(prisma, userId, teamId);
  if (!ctx) notFound();
  const canManage = canManageRivals(ctx.role);

  let list = await loadRivalList(prisma, ctx);
  const queue: RivalDemosState[] = [];
  if (canManage) {
    for (const id of list.active.slice(0, MAX_QUEUES)) {
      const state = await loadRivalDemos(prisma, ctx, id, userId);
      if (state && !queue.some((q) => q.rivalId === state.rivalId)) queue.push(state);
    }
    // Reading a queue can settle who the rival is: the list then has a new row.
    if (queue.some((q) => q.players.length > 0 && !list.rows.some((r) => r.id === q.rivalId))) list = await loadRivalList(prisma, ctx);
  }
  const [limit, oldDemos, candidates, access] = canManage
    ? await Promise.all([checkMonthlyDemoLimit(userId), countOldDemos(prisma, userId), rivalCandidates(ctx, userId), loadTeamAccess(prisma, teamId)])
    : [null, 0, null, null];
  const full = access != null && !access.paid && (await prisma.teamRival.count({ where: { teamId } })) >= access.limits.rivals;
  const oldKey = { one: "teamRivals.oldOne", few: "teamRivals.oldFew", many: "teamRivals.oldMany" } as const;

  return (
    <TeamFrame team={ctx.team} active="rivals" title={t("teamRivals.title")}>
      {canManage && candidates ? (
        <RivalDrop
          teamId={teamId}
          queue={queue}
          left={limit && Number.isFinite(limit.remaining) ? limit.remaining : null}
          full={full ? t("teamRivals.freeFull") : null}
          big={list.rows.length === 0 && queue.length === 0}
          otherWays={<RivalAdd teamId={teamId} {...candidates} />}
        />
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamRivals.managersOnly")}</p>
      )}
      {oldDemos > 0 && <OldFolders teamId={teamId} text={t(oldKey[pluralForm(locale, oldDemos)], { n: oldDemos })} />}
      {(list.rows.length > 0 || list.groups.length > 0 || !canManage) && (
        <PanelGroup panels={["rywale.lista"]}>
          <RivalList teamId={teamId} rows={list.rows} groups={list.groups} canManage={canManage} />
        </PanelGroup>
      )}
    </TeamFrame>
  );
}
