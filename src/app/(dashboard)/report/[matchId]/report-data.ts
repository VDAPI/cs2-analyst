/**
 * What every tab of the report needs, for the three pages that show one: the
 * player's own report, /demo and a public link. Tab-only data (role, coach,
 * norms) is read by the tab itself.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { getFindings } from "@/lib/findings/persist";
import { loadHitsTaken, loadPlayerReport, loadSituationMatch } from "@/lib/findings/player-report";
import { buildSituations, costlyCounts } from "@/lib/findings/situations";
import { toFindingView } from "@/lib/findings/view";

export const REPORT_TABS = ["fix", "role", "coach", "pro", "good", "all"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];
export const asReportTab = (v: string | undefined): ReportTab => REPORT_TABS.find((x) => x === v) ?? "fix";

export const REPORT_MATCH_SELECT = {
  id: true,
  map: true,
  scoreCT: true,
  scoreT: true,
  players: { select: { steamId: true, name: true, team: true, kills: true, deaths: true, adr: true, hltvRating: true } },
} satisfies Prisma.MatchSelect;
export type ReportMatch = Prisma.MatchGetPayload<{ select: typeof REPORT_MATCH_SELECT }>;
export type ReportPlayer = ReportMatch["players"][number];

export async function loadReport(
  prisma: PrismaClient,
  match: ReportMatch,
  /** SteamIDs to try, best first; without a match the player with the most to fix. */
  wanted: Array<string | null | undefined>
) {
  const [rows, situationMatch] = await Promise.all([getFindings(prisma, match.id), loadSituationMatch(prisma, match.id)]);
  const findings = rows.map(toFindingView);
  const counts = costlyCounts(findings, situationMatch, match.players.map((p) => p.steamId));
  const byCost = [...match.players].sort((a, b) => (counts.get(b.steamId) ?? 0) - (counts.get(a.steamId) ?? 0));
  const player = wanted.map((id) => match.players.find((p) => p.steamId === id)).find(Boolean) ?? byCost[0];
  if (!player) return null;
  const [loaded, hits] = await Promise.all([
    loadPlayerReport(prisma, match.id, player.steamId, findings),
    loadHitsTaken(prisma, match.id, player.steamId),
  ]);
  return {
    match,
    player,
    counts,
    ...loaded,
    hits,
    situationMatch,
    situations: buildSituations(findings, situationMatch, player.steamId),
    nameOf: new Map(match.players.map((p) => [p.steamId, p.name])),
  };
}
export type LoadedReport = NonNullable<Awaited<ReturnType<typeof loadReport>>>;
