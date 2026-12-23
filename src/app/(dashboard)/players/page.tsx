import { prisma } from "@/lib/db/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Studio, StudioHeader } from "@/components/studio";
import { EmptyState, InfoPopover, InitialsAvatar, buttonVariants, pageSlice } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { MIN_RANKED_MATCHES, listPlayers } from "@/lib/progress/player-list";
import { uniqueDemos } from "@/lib/team/load";
import { cn } from "@/lib/utils/cn";
import { GitCompareArrows, Users } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { StartActions } from "@/components/onboarding/getting-started";
import { ScreenCount, ToolPager } from "@/components/tools/tool-screen";

const PLAYERS_PER_PAGE = 25;

export default async function PlayersPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t }] = await Promise.all([getServerSession(authOptions), getT()]);
  const userId = session?.user?.id;

  const matches = userId
    ? await prisma.match.findMany({
        where: { upload: { kind: "PLAYER", userId } },
        orderBy: { date: "asc" }, // the last nickname wins
        select: {
          id: true,
          map: true,
          date: true,
          totalTicks: true,
          scoreCT: true,
          scoreT: true,
          players: {
            select: {
              steamId: true,
              name: true,
              team: true,
              kills: true,
              deaths: true,
              adr: true,
              hltvRating: true,
              hsPercent: true,
              firstKills: true,
              firstDeaths: true,
            },
          },
        },
      })
    : [];

  // One demo uploaded twice is one match.
  const all = listPlayers(uniqueDemos(matches).flatMap((m) => m.players));
  const { items: players, page, pages } = pageSlice(all, Number((await searchParams).page), PLAYERS_PER_PAGE);
  return (
    <Studio>
      <StudioHeader
        title={t("raport.gracze.title")}
        meta={
          all.length > 0 && (
            <>
              <span className="hidden sm:inline">
                <ScreenCount label={t("raport.gracze.title")} n={all.length} />
              </span>
              <InfoPopover label={t("raport.gracze.info")}>{t("raport.gracze.infoText", { min: MIN_RANKED_MATCHES })}</InfoPopover>
              {all.length >= 2 && (
                <Link href="/compare" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                  <GitCompareArrows className="h-4 w-4" aria-hidden />
                  {t("raport.gracze.compare")}
                </Link>
              )}
            </>
          )
        }
      />

      {all.length === 0 ? (
        <div className="p-3 sm:p-5">
          <EmptyState icon={Users} title={t("raport.gracze.empty")} description={t("raport.gracze.emptyText")} action={<StartActions />} />
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col" className="sm:pl-5">{t("raport.gracze.player")}</th>
                {/* The sorted column comes first, so the order makes sense on a phone too. */}
                <th scope="col" aria-sort="descending">
                  {t("raport.gracze.rating")} <span aria-hidden>↓</span>
                </th>
                {(["kd", "adr", "matches", "kills", "deaths", "hs", "fk", "fd"] as const).map((key) => (
                  <th key={key} scope="col">
                    {t(`raport.gracze.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map((p, i) => (
                <Fragment key={p.steamId}>
                  {/* Where the ranking ends; not needed when nobody has enough matches yet. */}
                  {!p.ranked && all[0].ranked && (i === 0 || players[i - 1].ranked) && (
                    <tr>
                      <th scope="rowgroup" colSpan={10} className="border-b border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left font-medium text-[var(--text-tertiary)] sm:pl-5">
                        {t("raport.gracze.few", { min: MIN_RANKED_MATCHES })}
                      </th>
                    </tr>
                  )}
                  <tr>
                    <td className="sm:pl-5">
                      <Link
                        href={`/players/${p.steamId}`}
                        className="flex min-h-11 min-w-0 items-center gap-2.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent)] md:min-h-0"
                      >
                        {/* Without it a phone shows the edge of the next column: the table goes on. */}
                        <span className="hidden sm:block">
                          <InitialsAvatar name={p.name} size="sm" />
                        </span>
                        <span className="truncate">{p.name}</span>
                      </Link>
                    </td>
                    <td className={cn("font-semibold", p.ranked && ratingClass(p.rating))}>{p.rating.toFixed(2)}</td>
                    <td className={cn("font-semibold", p.ranked && ratingClass(p.kd))}>{p.kd.toFixed(2)}</td>
                    <td className={cn(p.ranked && "text-[var(--text-primary)]")}>{p.adr.toFixed(1)}</td>
                    <td>{p.matches}</td>
                    <td className={cn(p.ranked && "text-[var(--text-primary)]")}>{p.kills.toFixed(1)}</td>
                    <td>{p.deaths.toFixed(1)}</td>
                    <td>{p.hs.toFixed(0)}%</td>
                    <td>{p.firstKills.toFixed(1)}</td>
                    <td>{p.firstDeaths.toFixed(1)}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ToolPager page={page} pages={pages} path="/players" />
    </Studio>
  );
}

/** From 1.2 up a good result; a weak one only steps back: red is for mistakes (STYL.md §5). */
function ratingClass(v: number): string {
  return v >= 1.2 ? "text-[var(--good)]" : v >= 0.8 ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]";
}
