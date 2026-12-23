/**
 * One message on the team's Discord channel after each team match. The channel
 * is a webhook the owner or coach sets in the team settings. Called next to
 * the player's own notification; several members uploading the same demo get
 * one message (`Team.discordDemoKeys`).
 */
import { createHash } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { createT } from "@/lib/i18n/translate";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/config";
import { getFindings } from "@/lib/findings/persist";
import { demoKey, findTeamMatches, loadTeamMatchInputs, withTeamLock } from "@/lib/team/load";
import { rosterSteamIds, teamSideInMatch, type FinalSide } from "@/lib/team/roster";
import { buildTeamDashboard, pct, type TeamDashboard } from "@/lib/team/stats";
import { teamMatchMessage, type DiscordMessage, type TeamMatchSummary } from "./format";
import { normalizeWebhookUrl } from "./link";
import { appBaseUrl, DiscordApiError, executeWebhook } from "./rest";

/** Announced demos remembered per team. */
const KEYS_KEPT = 200;
/** Earlier matches behind "usual", and the fewest that make a usual. */
const USUAL_MATCHES = 20;
const USUAL_MIN = 3;
/** Newest team matches searched for those earlier ones. */
const SCANNED_MATCHES = 60;
const RETRY_MS = 2000;
/** Mistakes the team makes together; aim and movement are each player's own report. */
const TEAM_CATEGORIES = new Set(["teamplay", "positioning", "utility", "economy"]);

const TEAM_SELECT = {
  id: true,
  discordWebhookUrl: true,
  extraSteamIds: true,
  members: {
    select: { userId: true, role: true, steamId: true, user: { select: { steamId: true, locale: true } } },
  },
} as const;

interface ChannelTeam {
  id: string;
  discordWebhookUrl: string | null;
  extraSteamIds: string[];
  members: Array<{ userId: string; role: string; steamId: string | null; user: { steamId: string | null; locale: string | null } }>;
}

const rosterOf = (team: ChannelTeam) =>
  rosterSteamIds(team.members.map((m) => ({ steamId: m.steamId, accountSteamId: m.user.steamId })), team.extraSteamIds);

/** The channel speaks its owner's language. */
function localeOf(team: ChannelTeam): Locale {
  const locale = team.members.find((m) => m.role === "OWNER")?.user.locale;
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

/** The message's numbers from the match's own dashboard and the one of earlier matches. Pure. */
export function teamMatchSummary(match: TeamDashboard, earlier: TeamDashboard | null, side: FinalSide): TeamMatchSummary {
  const [m] = match.recent;
  const traded = (d: TeamDashboard) => pct({ played: d.trades.deaths, won: d.trades.traded });
  return {
    matchId: m.matchId,
    side,
    date: m.date,
    map: m.map,
    own: m.own,
    opp: m.opp,
    result: m.result,
    pistols: match.pistols,
    retakes: match.retakes,
    trade: traded(match),
    usualTrade: earlier && earlier.matches >= USUAL_MIN ? traded(earlier) : null,
    mistakes: match.findings
      .filter((f) => TEAM_CATEGORIES.has(f.category) && f.count >= 2)
      .slice(0, 3)
      .map((f) => ({ type: f.type, count: f.count })),
  };
}

async function loadSummary(
  prisma: PrismaClient,
  team: ChannelTeam,
  match: { id: string; key: string; date: Date; teamSide: FinalSide }
): Promise<TeamMatchSummary | null> {
  const roster = rosterOf(team);
  await getFindings(prisma, match.id); // built on first read
  const earlier = (await findTeamMatches(prisma, { roster, memberUserIds: team.members.map((m) => m.userId) }, SCANNED_MATCHES))
    .filter((m) => m.date < match.date && demoKey(m) !== match.key)
    .slice(0, USUAL_MATCHES);
  const [own, before] = await Promise.all([
    loadTeamMatchInputs(prisma, [match]),
    loadTeamMatchInputs(prisma, earlier),
  ]);
  if (own.length === 0) return null;
  return teamMatchSummary(buildTeamDashboard(own, roster), before.length ? buildTeamDashboard(before, roster) : null, match.teamSide);
}

/** "unknown" = no answer in time: Discord may have posted it, so it must not be sent again. */
export type PostResult = "sent" | "refused" | "gone" | "unknown";

/** The request never left: no DNS answer or no connection. */
function neverSent(err: unknown): boolean {
  const code = err instanceof Error ? (err.cause as { code?: string } | undefined)?.code : undefined;
  return code !== undefined && ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"].includes(code);
}

/** Posts, trying once more after a server error; a deleted webhook (404) is forgotten. */
async function post(prisma: PrismaClient, team: ChannelTeam, message: DiscordMessage, retry = true): Promise<PostResult> {
  const webhook = normalizeWebhookUrl(team.discordWebhookUrl);
  if (!webhook) return "gone";
  try {
    await executeWebhook(webhook, message);
    return "sent";
  } catch (err) {
    const status = err instanceof DiscordApiError ? err.status : null;
    const refused = status !== null || neverSent(err);
    if (retry && refused && (status ?? 500) >= 500) {
      await new Promise((r) => setTimeout(r, RETRY_MS));
      return post(prisma, team, message, false);
    }
    if (status === 404) {
      await prisma.team.updateMany({ where: { id: team.id, discordWebhookUrl: team.discordWebhookUrl }, data: { discordWebhookUrl: null } });
    }
    console.warn(`[discord] team channel failed teamId=${team.id}`, err instanceof Error ? err.message : err);
    return status === 404 ? "gone" : refused ? "refused" : "unknown";
  }
}

/**
 * Announces an analysed match on the channel of every team of the uploader
 * that played it. Returns those teams' webhooks: they need no second message.
 */
export async function notifyTeamChannels(prisma: PrismaClient, userId: string, matchId: string): Promise<string[]> {
  const teams = await prisma.team.findMany({
    where: { discordWebhookUrl: { not: null }, members: { some: { userId } } },
    select: TEAM_SELECT,
  });
  if (teams.length === 0) return [];
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true, players: { select: { steamId: true, team: true } } },
  });
  if (!match) return [];
  const covered: string[] = [];
  const key = demoKey(match);
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 16);

  for (const team of teams) {
    const teamSide = teamSideInMatch(match.players, rosterOf(team));
    if (!teamSide) continue;
    if (team.discordWebhookUrl) covered.push(team.discordWebhookUrl);
    // Claimed under the team lock, so parallel uploads of one demo post once.
    const claimed = await withTeamLock(prisma, team.id, async (tx) => {
      const row = await tx.team.findUnique({ where: { id: team.id }, select: { discordDemoKeys: true } });
      if (!row || row.discordDemoKeys.includes(hash)) return false;
      await tx.team.update({ where: { id: team.id }, data: { discordDemoKeys: [...row.discordDemoKeys, hash].slice(-KEYS_KEPT) } });
      return true;
    });
    if (!claimed) continue;
    let keep = false;
    try {
      const summary = await loadSummary(prisma, team, { id: match.id, key, date: match.date, teamSide });
      if (summary) {
        const result = await post(prisma, team, teamMatchMessage(localeOf(team), summary, appBaseUrl()));
        keep = result === "sent" || result === "unknown";
      }
    } finally {
      // Not delivered: the next upload of this demo may try again.
      if (!keep) {
        await withTeamLock(prisma, team.id, async (tx) => {
          const row = await tx.team.findUnique({ where: { id: team.id }, select: { discordDemoKeys: true } });
          if (row) await tx.team.update({ where: { id: team.id }, data: { discordDemoKeys: row.discordDemoKeys.filter((k) => k !== hash) } });
        });
      }
    }
  }
  return covered;
}

/** "Test" in the team settings: the team's latest match marked as a test, or one line when it has none. */
export async function sendTeamTest(prisma: PrismaClient, teamId: string): Promise<PostResult> {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: TEAM_SELECT });
  if (!team) return "gone";
  const [last] = await findTeamMatches(prisma, { roster: rosterOf(team), memberUserIds: team.members.map((m) => m.userId) }, 1);
  const summary = last && (await loadSummary(prisma, team, { id: last.id, key: demoKey(last), date: last.date, teamSide: last.teamSide }));
  const locale = localeOf(team);
  return post(
    prisma,
    team,
    summary
      ? teamMatchMessage(locale, summary, appBaseUrl(), { test: true })
      : { content: createT(locale)("discord.teamTest"), allowed_mentions: { parse: [] } }
  );
}
