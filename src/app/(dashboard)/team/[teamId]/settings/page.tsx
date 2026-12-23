import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { ensureInviteCode, getTeamContext } from "@/lib/team/load";
import { OVERVIEW_MATCHES } from "@/lib/team/overview";
import { canManageContent, canManageTeam, minTogether } from "@/lib/team/roster";
import { LINEUP_SIZE } from "@/lib/team/squad";
import { loadSquad } from "@/lib/team/squad-load";
import { SquadActions } from "@/components/team/squad/squad-actions";
import { SquadScreen } from "@/components/team/squad/squad-screen";
import { TeamDiscord } from "@/components/team/team-discord";
import { TeamFrame } from "@/components/team/team-frame";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** /team/[teamId]/settings — the roster: who plays and how, who is who in demos, invitations and roles. */
export default async function SquadPage({ params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId } = await params;
  const { t } = await getT();
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();

  const manages = canManageContent(ctx.role);
  const isOwner = canManageTeam(ctx.role);
  const access = await loadTeamAccess(prisma, teamId);
  const [squad, inviteCode, channel] = await Promise.all([
    // As many matches as the overview reads, or the same player has two ratings.
    loadSquad(prisma, ctx, session.user.id, Math.min(OVERVIEW_MATCHES, access.limits.matches)),
    manages ? ensureInviteCode(prisma, teamId, ctx.team.inviteCode) : null,
    // The webhook carries a token: only "set or not" leaves the server.
    manages ? prisma.team.findUnique({ where: { id: teamId }, select: { discordWebhookUrl: true } }) : null,
  ]);
  const seats = access.paid ? access : null;
  const short = squad.players.filter((p) => p.steamId).length < LINEUP_SIZE;
  const others = squad.players
    .flatMap((p) => (p.member && !p.member.isMe ? [{ id: p.member.id, role: p.member.role, name: p.name ?? p.inGameName ?? t("common.noName") }] : []))
    .sort((a, b) => Number(b.role === "COACH") - Number(a.role === "COACH"));

  return (
    <TeamFrame
      team={ctx.team}
      active="squad"
      title={t("teamSquad.title")}
      actions={
        <SquadActions
          team={{ id: teamId, name: ctx.team.name, tag: ctx.team.tag }}
          meId={ctx.memberId}
          isOwner={isOwner}
          pays={access.payerId === session.user.id}
          others={others.map(({ id, name }) => ({ id, name }))}
          inviteCode={inviteCode}
          seats={seats}
          short={short}
        />
      }
    >
      <SquadScreen
        team={{ id: teamId, name: ctx.team.name }}
        // Who else played with us comes from teammates' demos: only for whoever builds the roster.
        squad={manages ? squad : { ...squad, peers: [], others: [] }}
        seats={seats}
        extras={ctx.team.extraSteamIds}
        inviteCode={inviteCode}
        isOwner={isOwner}
        canManageRoster={manages}
        short={short}
        together={minTogether(ctx.roster.length)}
        tradeSeconds={TRADE_WINDOW_S}
      />
      {channel && (
        <TeamDiscord teamId={teamId} connected={channel.discordWebhookUrl != null} minPlayers={ctx.roster.length < 2 ? null : minTogether(ctx.roster.length)} />
      )}
    </TeamFrame>
  );
}
