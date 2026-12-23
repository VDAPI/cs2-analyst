import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { siteCallouts } from "@/lib/team/play-map";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { reportLanes, topUtility, utilName } from "@/lib/team/breakdown-text";
import { matchView, usualSpot } from "@/lib/team/match-view";
import { formatDate } from "@/lib/utils/formatters";
import { EmptyState, buttonVariants } from "@/components/ui";
import { MatchScreen, type PlayerSpot, type SideUtility } from "@/components/team/match/match-screen";
import { Users } from "lucide-react";
import { loadTeamMatch } from "./load";

export const metadata = { title: "Mecz drużyny — CS2 Analyst" };

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ side?: string; round?: string }>;
}

const UTILITY_ROWS = 6;

const ROLE_KEY: Record<string, MessageKey> = {
  awp: "antistrat.roleAwp",
  entry: "antistrat.roleEntry",
  lurk: "antistrat.roleLurk",
  anchor: "antistrat.roleAnchor",
};

/** /matches/[matchId]/team — one team's match, round by round: why rounds were lost and what was played. */
export default async function MatchTeamPage({ params, searchParams }: Props) {
  const [{ matchId }, query, { t }] = await Promise.all([params, searchParams, getT()]);
  const data = await loadTeamMatch(matchId, query.side, t);
  if (!data) notFound();
  const { match, report } = data;
  if (!report) {
    return (
      <EmptyState
        icon={Users}
        title={t("teamDemo.unavailable")}
        description=""
        action={
          <Link href={`/matches/${matchId}`} className={buttonVariants({ variant: "secondary" })}>
            {t("teamMatch.back")}
          </Link>
        }
      />
    );
  }

  const map = reportLanes(report);
  const { sites } = await getMapPlaces(prisma, match.map);
  const spot = (steamId: string, side: "CT" | "T") => {
    const s = usualSpot(report, steamId, side);
    return s ? `${s.place} ${s.n}/${s.of}` : "—";
  };
  const players: PlayerSpot[] = report.players.map((p) => ({
    steamId: p.steamId,
    name: p.name,
    roles: p.roles.map((r) => t(ROLE_KEY[r])),
    t: spot(p.steamId, "T"),
    ct: spot(p.steamId, "CT"),
    kd: `${p.kills}/${p.deaths}`,
  }));
  const utility: SideUtility[] = (["T", "CT"] as const)
    .map((side) => ({
      side,
      top: topUtility(
        map,
        report.rounds.filter((r) => r.side === side),
        UTILITY_ROWS
      ).map((u) => ({ name: utilName(t, u.type), place: u.place, count: u.count })),
    }))
    .filter((u) => u.top.length > 0);
  const asked = Number(query.round);

  return (
    <MatchScreen
      // The other team is another report: start over with its own findings.
      key={data.side}
      matchId={matchId}
      map={match.map}
      date={formatDate(match.date)}
      teams={data.lineups}
      side={data.side}
      score={data.score}
      view={matchView(t, report, { tickRate: match.tickRate, whose: data.whose })}
      // Without stored positions there is no "where".
      players={report.rounds.some((r) => r.positions.length > 0) ? players : []}
      utility={utility}
      round={report.rounds.some((r) => r.round === asked) ? asked : null}
      callouts={siteCallouts(match.map, sites)}
      boardTeams={data.teams}
      filing={data.filing}
    />
  );
}
