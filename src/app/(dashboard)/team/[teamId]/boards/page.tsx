import Link from "next/link";
import { Play, X } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { clockText, parseBoardData, stepName, tellingStep, type BoardSide, type BoardStep } from "@/lib/team/board";
import { boardTitle, isTheirs } from "@/lib/team/board-cast";
import { rivalNicks } from "@/lib/team/board-cast-load";
import { throwsOf } from "@/lib/team/board-time";
import { loadPlayRecords, siteLetters, type PlayRecord } from "@/lib/team/board-round";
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
import { TeamFrame } from "@/components/team/team-frame";
import { BoardThumb } from "@/components/team/tactics/board-thumb";
import { NadeCounts } from "@/components/team/tactics/nade-counts";
import { NewTactic } from "@/components/team/tactics/new-tactic";
import { TacticMenu } from "@/components/team/tactics/tactic-menu";

interface Props {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ map?: string; rival?: string; by?: string }>;
}

interface Card {
  id: string;
  /** Without the rival and the round: they have their own line. */
  title: string;
  name: string;
  map: string;
  side: BoardSide | null;
  steps: BoardStep[];
  rival: { id: string; name: string } | null;
  /** The rival plays it; else it is ours, against them. */
  theirs: boolean;
  /** The played round it comes from. */
  round: { n: number; won: boolean | null } | null;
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

  const [rows, { paid, limits }, matches] = await Promise.all([
    prisma.tacticBoard.findMany({
      where: { teamId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, map: true, side: true, data: true, updatedAt: true, createdById: true, rival: { select: { id: true, name: true, steamIds: true } } },
    }),
    loadTeamAccess(prisma, teamId),
    findTeamMatches(prisma, ctx, 1),
  ]);
  const full = rows.length >= limits.boards;
  const boards = rows.map(({ data, ...b }) => ({ ...b, data: parseBoardData(data, b.map) }));
  const sources = boards.flatMap((b) => b.data?.source ?? []);
  const [nicks, played] = await Promise.all([
    rivalNicks(prisma, [...new Map(rows.flatMap((b) => (b.rival ? [[b.rival.id, b.rival] as const] : []))).values()]),
    sources.length > 0
      ? prisma.round.findMany({ where: { OR: sources.map((r) => ({ matchId: r.matchId, number: r.round })) }, select: { matchId: true, number: true, winner: true } })
      : [],
  ]);
  const all = boards.map(({ data, side: stored, createdById, ...b }): Card => {
    const side = stored === "CT" || stored === "T" ? stored : null;
    const source = data?.source;
    const winner = source && played.find((r) => r.matchId === source.matchId && r.number === source.round)?.winner;
    return {
      ...b,
      side,
      title: boardTitle(b.name, { rival: b.rival?.name, round: source?.round }),
      theirs: !!b.rival && !!data && isTheirs(data, side, nicks.get(b.rival.id) ?? []),
      round: source ? { n: source.round, won: winner && side ? winner === side : null } : null,
      steps: data?.steps ?? [{ name: "", items: [] }],
      canEdit: canEditItem(ctx.role, userId, createdById),
    };
  });

  const count = (list: Card[], map: string) => list.filter((b) => b.map === map).length;
  const maps = [...new Set(all.map((b) => b.map))].sort((a, b) => count(all, b) - count(all, a) || a.localeCompare(b));
  // "Grają 9z" and "na 9z" are two different things to look for.
  const plans = [...new Map(all.flatMap((b) => (b.rival ? [[planKey(b), { rival: b.rival, theirs: b.theirs }] as const] : []))).entries()]
    .map(([key, p]) => ({ key, ...p, n: all.filter((b) => planKey(b) === key).length }))
    .sort((a, b) => a.rival.name.localeCompare(b.rival.name) || Number(a.theirs) - Number(b.theirs));
  const map = maps.includes(filter.map ?? "") ? filter.map : undefined;
  const plan = plans.find((p) => p.rival.id === filter.rival && p.theirs === (filter.by === "them"));
  const shown = all.filter((b) => (!map || b.map === map) && (!plan || planKey(b) === plan.key)).sort((a, b) => Number(a.theirs) - Number(b.theirs));
  const href = (next: { map?: string; plan?: typeof plan }) => {
    const query = new URLSearchParams({ ...(next.map ? { map: next.map } : {}), ...(next.plan ? { rival: next.plan.rival.id, ...(next.plan.theirs ? { by: "them" } : {}) } : {}) });
    return `/team/${teamId}/boards${query.size ? `?${query}` : ""}`;
  };
  const shownMaps = maps.filter((m) => count(shown, m) > 0);
  const [sites, records] = await Promise.all([
    Promise.all(shownMaps.map(async (m) => [m, await siteLetters(prisma, m)] as const)).then((all) => new Map(all)),
    loadPlayRecords(prisma, t, ctx, boards.flatMap((b) => {
      const source = b.data?.source;
      const theirs = all.find((c) => c.id === b.id)?.theirs;
      return source ? [{ id: b.id, matchId: source.matchId, round: source.round, rival: theirs ? b.rival : null }] : [];
    })),
  ]);
  // Few things to choose from need no filter: they are all on the screen.
  const byMap = maps.length >= 4 || !!map;
  const byPlan = plans.length >= 2 || !!plan;
  const create = <NewTactic teamId={teamId} maps={boardMaps().map((m) => m.name)} played={matches.length > 0} />;

  if (all.length === 0) {
    return (
      <TeamFrame team={ctx.team} active="tactics" title={t("teamTactics.title")}>
        <div className="grid justify-items-center gap-5 px-4 py-20 text-center">
          <p className="max-w-sm text-[var(--text-secondary)]">{t(matches.length > 0 ? "teamTactics.emptyPlayed" : "teamTactics.empty")}</p>
          {create}
        </div>
      </TeamFrame>
    );
  }

  return (
    <TeamFrame team={ctx.team} active="tactics" title={t("teamTactics.title")} actions={full && !paid ? undefined : create}>
      {full && !paid && <UpgradeHint text={t("teamTactics.limitFree", { n: limits.boards })} action={t("teamOverview.plan")} className="rounded-none border-0 border-b border-solid border-[var(--border)] sm:px-5" />}
      {(byMap || byPlan) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--border)] px-3 py-2.5 sm:px-5">
          {byMap && (
            <Filter
              label={t("teamTactics.maps")}
              items={maps.map((m) => ({ key: m, active: m === map, href: href({ map: m === map ? undefined : m, plan }), text: mapDisplayName(m), image: mapThumbUrl(m), n: count(all, m) }))}
            />
          )}
          {byPlan && (
            <Filter
              label={t("teamTactics.whoPlays")}
              items={plans.map((p) => ({ key: p.key, active: p === plan, href: href({ map, plan: p === plan ? undefined : p }), text: whose(t, p)!, n: p.n }))}
            />
          )}
        </div>
      )}
      <PanelGroup panels={shownMaps.map(panelId)}>
        {shownMaps.map((m) => {
          const cards = shown.filter((b) => b.map === m);
          return (
            <Panel key={m} id={panelId(m)} title={mapDisplayName(m)} summary={cards.length}>
              {/* Both sides of a map next to each other: that is how it is prepared. */}
              <div className={cn(cards.some((b) => b.side === "T") && cards.some((b) => b.side === "CT") && "lg:grid lg:grid-cols-2 [&>section]:lg:border-b-0 [&>section+section]:lg:border-l")}>
              {(["T", "CT", null] as const).map((side) => {
                const own = cards.filter((b) => b.side === side);
                if (own.length === 0) return null;
                return (
                  <section key={side ?? "both"} aria-label={`${mapDisplayName(m)} ${side ?? t("teamTactics.bothSides")}`} className="border-[var(--border)] px-3 pb-4 pt-3 [&:not(:last-child)]:border-b sm:grid sm:grid-cols-[36px_minmax(0,1fr)] sm:px-5">
                    <h3 className="font-mono text-base font-bold max-sm:mb-2" style={side ? { color: SIDE_VAR[side] } : { color: "var(--text-secondary)" }}>
                      {side ?? t("teamTactics.bothSides")}
                    </h3>
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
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
                              <Link
                                href={`/team/${teamId}/boards/${b.id}`}
                                className="font-semibold leading-snug text-[var(--text-primary)] after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[0_0_0_3px_var(--accent-glow)] min-w-0 flex-1 max-sm:line-clamp-2 max-sm:text-sm sm:truncate"
                              >
                                {b.title}
                              </Link>
                            <span className="relative -mr-1.5 -mt-1.5 flex h-6 items-center">
                              <TacticMenu teamId={teamId} board={{ id: b.id, name: b.name }} canEdit={b.canEdit} canCopy={!full} />
                            </span>
                          </div>
                          <Facts board={b} record={records.get(b.id)} t={t} />
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              </div>
            </Panel>
          );
        })}
      </PanelGroup>
    </TeamFrame>
  );
}

const panelId = (map: string) => `taktyki.${map.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;

const planKey = (b: Pick<Card, "theirs"> & { rival: { id: string } | null }) => `${b.rival?.id}|${b.theirs}`;
const whose = (t: TFunction, b: Pick<Card, "rival" | "theirs">) => b.rival && t(b.theirs ? "teamTactics.theyPlay" : "teamTactics.weOn", { name: b.rival.name });

/** What the tactic is: its grenades and when it goes, then who plays it and how the round it comes from ended. */
function Facts({ board: b, record, t }: { board: Card; /** How often this play won in the match it comes from. */ record?: PlayRecord; t: TFunction }) {
  const nades = b.steps.flatMap((_, i) => throwsOf(b.steps, i));
  const main = b.steps[tellingStep(b.steps, b.side)];
  const when = [main.clock != null && clockText(main.clock), b.steps.length > 1 && stepName(main).toLowerCase()].filter(Boolean).join(" ");
  const who = whose(t, b);
  // A renamed tactic is not that play any more.
  const played = record?.name === b.title ? record : null;
  return (
    <div className="grid gap-0.5 text-[13px] leading-5 text-[var(--text-secondary)] max-sm:mt-0.5">
      {(nades.length > 0 || when) && (
        <p className="flex min-w-0 flex-wrap gap-x-3 tabular-nums">
          <NadeCounts nades={nades} />
          {when && <span className="whitespace-nowrap">{when}</span>}
        </p>
      )}
      <p className="flex min-w-0 flex-wrap gap-x-3">
        {who && <span className={cn("max-w-full truncate first-letter:uppercase", b.theirs && "font-medium text-[var(--text-primary)]")}>{who}</span>}
        {b.round && (
          <span className="whitespace-nowrap">
            <span className="font-mono tabular-nums">R{b.round.n}</span>
            {b.round.won != null && <span className={cn("ml-1.5", b.round.won && "text-[var(--accent-2)]")}>{t(b.round.won ? "teamTactics.won" : "teamTactics.lost")}</span>}
          </span>
        )}
        {played && (
          <span className="whitespace-nowrap" title={t("teamTactics.recordTitle", { won: played.won, n: played.n })}>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">{played.won}/{played.n}</span> {t("teamTactics.record")}
          </span>
        )}
        {/* The date is the first to go when there is no room. */}
        <span className="ml-auto h-5 overflow-hidden whitespace-nowrap text-[var(--text-tertiary)] max-sm:hidden">{formatShortDate(b.updatedAt)}</span>
      </p>
    </div>
  );
}

/** Links that narrow the list to one map or rival; the chosen one has an × that takes it off again. */
function Filter({ label, items }: { label: string; items: Array<{ key: string; active: boolean; href: string; text: string; image?: string; n?: number }> }) {
  return (
    <nav aria-label={label} className="flex max-w-full items-center gap-2 overflow-x-auto text-sm [scrollbar-width:none]">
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
          <span className="inline-block first-letter:uppercase">{i.text}</span>
          {i.n != null && <span className="font-mono tabular-nums text-[var(--text-tertiary)]">{i.n}</span>}
          {i.active && <X className="-mr-1 h-4 w-4" aria-hidden />}
        </Link>
      ))}
    </nav>
  );
}
