import Link from "next/link";
import { Play, X } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { UTILITY_TYPES, clockText, parseBoardData, stepName, tellingStep, type BoardSide, type BoardStep } from "@/lib/team/board";
import { throwsOf } from "@/lib/team/board-time";
import { radarPoint, siteCallouts } from "@/lib/team/play-map";
import { findTeamMatches, getTeamContext } from "@/lib/team/load";
import { boardMaps } from "@/lib/team/maps";
import { canEditItem } from "@/lib/team/roster";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { mapThumbUrl } from "@/lib/utils/maps";
import { cn } from "@/lib/utils/cn";
import { UpgradeHint } from "@/components/billing/upgrade-hint";
import { Panel, PanelGroup } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { NADE_VAR } from "@/components/team/play-map";
import { TeamFrame } from "@/components/team/team-frame";
import { BoardThumb } from "@/components/team/tactics/board-thumb";
import { NewTactic } from "@/components/team/tactics/new-tactic";
import { TacticMenu } from "@/components/team/tactics/tactic-menu";

interface Props {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ map?: string; rival?: string }>;
}

interface Card {
  id: string;
  name: string;
  map: string;
  side: BoardSide | null;
  steps: BoardStep[];
  rival: { id: string; name: string } | null;
  updatedAt: Date;
  canEdit: boolean;
}

/** /team/[teamId]/boards — the team's tactics as small maps, by map and side. */
export default async function TacticsPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const { teamId } = await params;
  const filter = await searchParams;
  const { t } = await getT();
  const ctx = await getTeamContext(prisma, userId, teamId);
  if (!ctx) notFound();

  const [rows, { paid, limits }, played] = await Promise.all([
    prisma.tacticBoard.findMany({
      where: { teamId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, map: true, side: true, data: true, updatedAt: true, createdById: true, rival: { select: { id: true, name: true } } },
    }),
    loadTeamAccess(prisma, teamId),
    findTeamMatches(prisma, ctx, 1),
  ]);
  const full = rows.length >= limits.boards;
  const all = rows.map(
    ({ data, side, createdById, ...b }): Card => ({
      ...b,
      side: side === "CT" || side === "T" ? side : null,
      steps: parseBoardData(data, b.map)?.steps ?? [{ name: "", items: [] }],
      canEdit: canEditItem(ctx.role, userId, createdById),
    })
  );

  const count = (list: Card[], map: string) => list.filter((b) => b.map === map).length;
  const maps = [...new Set(all.map((b) => b.map))].sort((a, b) => count(all, b) - count(all, a) || a.localeCompare(b));
  const rivals = [...new Map(all.flatMap((b) => (b.rival ? [[b.rival.id, b.rival] as const] : []))).values()].sort((a, b) => a.name.localeCompare(b.name));
  const map = maps.includes(filter.map ?? "") ? filter.map : undefined;
  const rival = rivals.find((r) => r.id === filter.rival);
  const shown = all.filter((b) => (!map || b.map === map) && (!rival || b.rival?.id === rival.id));
  const href = (next: { map?: string; rival?: string }) => {
    const query = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1]));
    return `/team/${teamId}/boards${query.size ? `?${query}` : ""}`;
  };
  const shownMaps = maps.filter((m) => count(shown, m) > 0);
  const sites = new Map(
    await Promise.all(
      shownMaps.map(async (m) => {
        const px = radarPoint(m);
        return [m, siteCallouts(m, (await getMapPlaces(prisma, m)).sites).map(({ text, x, y }) => ({ text, at: px(x, y) }))] as const;
      })
    )
  );
  // Few things to choose from need no filter: they are all on the screen.
  const byMap = maps.length >= 4 || !!map;
  const byRival = rivals.length >= 2 || !!rival;
  const create = <NewTactic teamId={teamId} maps={boardMaps().map((m) => m.name)} played={played.length > 0} />;

  if (all.length === 0) {
    return (
      <TeamFrame team={ctx.team} active="tactics" title={t("teamTactics.title")}>
        <div className="grid justify-items-center gap-5 px-4 py-20 text-center">
          <p className="max-w-sm text-[var(--text-secondary)]">{t(played.length > 0 ? "teamTactics.emptyPlayed" : "teamTactics.empty")}</p>
          {create}
        </div>
      </TeamFrame>
    );
  }

  return (
    <TeamFrame team={ctx.team} active="tactics" title={t("teamTactics.title")} actions={full && !paid ? undefined : create}>
      {full && !paid && <UpgradeHint text={t("teamTactics.limitFree", { n: limits.boards })} action={t("teamOverview.plan")} className="rounded-none border-0 border-b border-solid border-[var(--border)] sm:px-5" />}
      {(byMap || byRival) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--border)] px-3 py-2.5 sm:px-5">
          {byMap && (
            <Filter
              label={t("teamTactics.maps")}
              items={maps.map((m) => ({ key: m, active: m === map, href: href({ map: m === map ? undefined : m, rival: rival?.id }), text: mapDisplayName(m), image: mapThumbUrl(m), n: count(all, m) }))}
            />
          )}
          {byRival && (
            <Filter label={t("teamTactics.rivals")} caption items={rivals.map((r) => ({ key: r.id, active: r === rival, href: href({ map, rival: r === rival ? undefined : r.id }), text: r.name }))} />
          )}
        </div>
      )}
      <PanelGroup panels={shownMaps.map(panelId)}>
        {shownMaps.map((m) => {
          const cards = shown.filter((b) => b.map === m);
          return (
            <Panel key={m} id={panelId(m)} title={mapDisplayName(m)} summary={cards.length}>
              {(["T", "CT", null] as const).map((side) => {
                const own = cards.filter((b) => b.side === side);
                if (own.length === 0) return null;
                return (
                  <section key={side ?? "both"} aria-label={`${mapDisplayName(m)} ${side ?? t("teamTactics.bothSides")}`} className="border-b border-[var(--border)] px-3 pb-4 pt-3 last:border-b-0 sm:grid sm:grid-cols-[52px_minmax(0,1fr)] sm:px-5">
                    <h3 className="font-mono text-base font-bold max-sm:mb-2" style={side ? { color: SIDE_VAR[side] } : { color: "var(--text-secondary)" }}>
                      {side ?? t("teamTactics.bothSides")}
                    </h3>
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                      {own.map((b) => (
                        <li key={b.id} className="group/card relative min-w-0">
                          <div className="relative overflow-hidden rounded-md border border-[var(--border)] transition-colors group-hover/card:border-[var(--accent)]">
                            <BoardThumb map={b.map} steps={b.steps} side={b.side} sites={sites.get(b.map) ?? []} />
                            {/* Straight to the show, over the link that covers the card. */}
                            <Link
                              href={`/team/${teamId}/boards/${b.id}?present=1`}
                              aria-label={`${t("teamTactics.present")}: ${b.name}`}
                              title={t("teamTactics.present")}
                              className="absolute bottom-1 right-1 z-[1] grid h-11 w-11 place-items-center rounded-full text-[var(--text-primary)] outline-none [&:focus-visible>span]:shadow-[0_0_0_3px_var(--accent-glow)] [&:hover>span]:border-[var(--accent)] [&:hover>span]:bg-[var(--accent)] [&:hover>span]:text-[var(--on-accent)]"
                            >
                              <span className="grid h-9 w-9 place-items-center rounded-full border border-[var(--border-hover)] bg-[var(--surface-1)] transition-colors">
                                <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
                              </span>
                            </Link>
                          </div>
                          <div className="mt-1.5 flex min-w-0 items-start gap-1">
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/team/${teamId}/boards/${b.id}`}
                                className="font-semibold leading-snug max-sm:line-clamp-2 max-sm:text-sm sm:block sm:truncate text-[var(--text-primary)] after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[0_0_0_3px_var(--accent-glow)]"
                              >
                                {b.name}
                              </Link>
                              <p className="flex min-w-0 gap-x-3 gap-y-0.5 whitespace-nowrap text-[13px] max-sm:mt-0.5 max-sm:flex-wrap text-[var(--text-secondary)]">
                                <Gist steps={b.steps} />
                                {b.rival && !b.name.includes(b.rival.name) && <span className="min-w-0 truncate">{t("teamTactics.vs", { name: b.rival.name })}</span>}
                                <span className="ml-auto text-[var(--text-tertiary)] max-sm:hidden">{formatShortDate(b.updatedAt)}</span>
                              </p>
                            </div>
                            <span className="relative -mr-1.5 -mt-1 flex">
                              <TacticMenu teamId={teamId} board={{ id: b.id, name: b.name }} canEdit={b.canEdit} canCopy={!full} />
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </Panel>
          );
        })}
      </PanelGroup>
    </TeamFrame>
  );
}

const panelId = (map: string) => `taktyki.${map.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;

/** What the tactic is in one line: its grenades by kind, and the clock and name of its main step. */
function Gist({ steps }: { steps: BoardStep[] }) {
  const count = new Map<string, number>();
  for (const n of steps.flatMap((_, i) => throwsOf(steps, i))) count.set(n.type, (count.get(n.type) ?? 0) + 1);
  const main = steps[tellingStep(steps)];
  const when = [main.clock != null && clockText(main.clock), steps.length > 1 && stepName(main).toLowerCase()].filter(Boolean).join(" ");
  return (
    <>
      {count.size > 0 && (
        <span className="flex gap-1.5 font-mono font-semibold tabular-nums">
          {UTILITY_TYPES.map((type) => count.get(type) && (
            <span key={type} style={{ color: NADE_VAR[type] }}>
              {count.get(type)}
              {type[0]}
            </span>
          ))}
        </span>
      )}
      {when && <span className="min-w-0 truncate tabular-nums">{when}</span>}
    </>
  );
}

/** Links that narrow the list to one map or rival; the chosen one has an × that takes it off again. */
function Filter({ label, caption, items }: { label: string; caption?: boolean; items: Array<{ key: string; active: boolean; href: string; text: string; image?: string; n?: number }> }) {
  return (
    <nav aria-label={label} className="flex max-w-full items-center gap-2 overflow-x-auto text-sm [scrollbar-width:none]">
      {caption && <span className="text-[var(--text-tertiary)]">{label}</span>}
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          scroll={false}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 font-medium transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11",
            i.active ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {i.image && <img src={i.image} alt="" className="h-6 w-6 object-contain" />}
          {i.text}
          {i.n != null && <span className="font-mono tabular-nums text-[var(--text-tertiary)]">{i.n}</span>}
          {i.active && <X className="-mr-1 h-4 w-4" aria-hidden />}
        </Link>
      ))}
    </nav>
  );
}
