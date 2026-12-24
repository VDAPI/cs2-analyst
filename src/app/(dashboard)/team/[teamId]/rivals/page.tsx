import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { getTeamContext } from "@/lib/team/load";
import { loadRivalDemos, type RivalDemosState } from "@/lib/team/rival-demos";
import { countOldDemos } from "@/lib/team/rival-import";
import { rivalToPrepare } from "@/lib/team/overview";
import { loadRivalHeadline, type RivalHeadline } from "@/lib/team/overview-rival";
import { loadRivalList, rivalCandidates } from "@/lib/team/rival-list";
import { canManageRivals } from "@/lib/team/roster";
import { PanelGroup } from "@/components/studio";
import { TeamFrame } from "@/components/team/team-frame";
import { OldFolders } from "@/components/team/rivals/old-folders";
import { RivalAdd } from "@/components/team/rivals/rival-add";
import { RivalDrop } from "@/components/team/rivals/rival-drop";
import { RivalLine } from "@/components/team/rivals/rival-line";
import { RivalList } from "@/components/team/rivals/rival-list";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** Queues opened at once; the rest are one click away in the list. */
const MAX_QUEUES = 5;
/** Rivals with a line about how they play; the rest have it on their sheet. */
const MAX_INSIGHTS = 12;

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
    ? await Promise.all([checkMonthlyDemoLimit(userId), countOldDemos(prisma, userId), rivalCandidates(prisma, ctx, userId), loadTeamAccess(prisma, teamId)])
    : [null, 0, null, null];
  const next = rivalToPrepare(list.rows);
  const prepare = next?.next ? next.rival.id : null;
  const insights: Record<string, React.ReactNode> = {};
  // One rival after another, the one to prepare for first: a sheet that isn't cached yet decodes its demos' whole replay.
  let last: Promise<unknown> = Promise.resolve();
  for (const r of [...list.rows].sort((a, b) => Number(b.id === prepare) - Number(a.id === prepare)).filter((r) => r.demos > 0).slice(0, MAX_INSIGHTS)) {
    const found: Promise<RivalHeadline | null> = last
      .then(() => loadRivalHeadline(prisma, ctx, r.steamIds, r.maps.map((m) => m.map)))
      .catch((err) => (console.error(`[team] rival line rival=${r.id}`, err), null));
    last = found;
    insights[r.id] = (
      <Suspense key={r.id} fallback={<span aria-hidden className="block h-9 rounded bg-[var(--surface-2)]" />}>
        <RivalLine t={t} found={found} />
      </Suspense>
    );
  }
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
          <RivalList teamId={teamId} rows={list.rows} groups={list.groups} canManage={canManage} prepare={prepare} insights={insights} />
        </PanelGroup>
      )}
    </TeamFrame>
  );
}
