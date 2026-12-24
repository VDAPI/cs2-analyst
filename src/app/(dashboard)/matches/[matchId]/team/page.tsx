import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { siteCallouts } from "@/lib/team/play-map";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { getT } from "@/lib/i18n/server";
import { matchNades, matchView, openingsOf, usualSpot } from "@/lib/team/match-view";
import { loadSideRoles } from "@/lib/team/squad-load";
import { formatDate } from "@/lib/utils/formatters";
import { EmptyState, buttonVariants } from "@/components/ui";
import { MatchScreen, type PlayerSpot } from "@/components/team/match/match-screen";
import { Users } from "lucide-react";
import { loadTeamMatch } from "./load";

export const metadata = { title: "Mecz drużyny — CS2 Analyst" };

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ side?: string; round?: string }>;
}

/** Grenades per side. */
const NADE_ROWS = 5;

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

  const [{ sites }, rolesOf] = await Promise.all([
    getMapPlaces(prisma, match.map),
    loadSideRoles(prisma, [matchId], report.players.map((p) => p.steamId)),
  ]);
  const players: PlayerSpot[] = report.players.map((p) => {
    const roles = rolesOf(p.steamId);
    const on = (side: "CT" | "T") => ({ role: roles[side][0] ?? null, spot: usualSpot(report, p.steamId, side, roles[side][0]?.site) });
    return { steamId: p.steamId, name: p.name, T: on("T"), CT: on("CT"), openings: openingsOf(report.rounds, p.steamId), kd: [p.kills, p.deaths] };
  });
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
      nades={matchNades(t, report, { tickRate: match.tickRate, rows: NADE_ROWS })}
      round={report.rounds.some((r) => r.round === asked) ? asked : null}
      callouts={siteCallouts(match.map, sites)}
      boardTeams={data.teams}
      filing={data.filing}
    />
  );
}
