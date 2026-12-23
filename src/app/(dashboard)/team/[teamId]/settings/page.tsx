import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { ensureInviteCode, getTeamContext } from "@/lib/team/load";
import { canManageContent, canManageTeam, minTogether } from "@/lib/team/roster";
import type { SquadSeats } from "@/lib/team/squad";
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
  const [squad, inviteCode, channel, account] = await Promise.all([
    loadSquad(prisma, ctx, session.user.id),
    manages ? ensureInviteCode(prisma, teamId, ctx.team.inviteCode) : null,
    // The webhook carries a token: only "set or not" leaves the server.
    manages ? prisma.team.findUnique({ where: { id: teamId }, select: { discordWebhookUrl: true } }) : null,
    prisma.user.findUnique({ where: { id: session.user.id }, select: { plan: true } }),
  ]);
  // Seats arrive with TeamMember.seat (PR 76): `await loadTeamAccess(prisma, teamId)`, null while it is not `paid`.
  const seats = null as SquadSeats | null;
  const others = squad.players
    .flatMap((p) => (p.member && !p.member.isMe ? [{ id: p.member.id, role: p.member.role, name: p.name ?? p.inGameName ?? t("common.noName") }] : []))
    .sort((a, b) => Number(b.role === "COACH") - Number(a.role === "COACH"));

  return (
    <TeamFrame
      team={ctx.team}
      active="squad"
      title={
        <>
          {t("teamSquad.title")} <span className="ml-1 text-base font-medium text-[var(--text-secondary)] sm:text-lg">{ctx.team.name}</span>
        </>
      }
      actions={
        <SquadActions
          team={{ id: teamId, name: ctx.team.name, tag: ctx.team.tag }}
          meId={ctx.memberId}
          isOwner={isOwner}
          pays={isOwner && account?.plan === "TEAM"}
          others={others.map(({ id, name }) => ({ id, name }))}
          inviteCode={inviteCode}
          seats={seats}
          small={squad.players.length < 5}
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
        together={minTogether(ctx.roster.length)}
      />
      {channel && (
        <TeamDiscord teamId={teamId} connected={channel.discordWebhookUrl != null} minPlayers={ctx.roster.length < 2 ? null : minTogether(ctx.roster.length)} />
      )}
    </TeamFrame>
  );
}
