import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { guessMemberSteamId } from "@/lib/team/load";
import { MAX_MEMBERS, MAX_TEAMS_PER_USER, isInviteCode, isSteamId64 } from "@/lib/team/roster";
import { inGameNames } from "@/lib/team/squad-load";
import { Studio } from "@/components/studio";
import { buttonVariants } from "@/components/ui";
import { JoinForm, type JoinPlayer } from "@/components/team/squad/join-form";

interface Props {
  params: Promise<{ code: string }>;
  /** `?gracz=<SteamID>`: the invitation was sent to this player of the roster. */
  searchParams: Promise<{ gracz?: string }>;
}

/** /team/join/<code> — an invitation: which team, who is in it, one button. */
export default async function JoinTeamPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  const [{ code }, { gracz }] = await Promise.all([params, searchParams]);
  // The middleware sends signed-out visitors to /login and back here.
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(`/team/join/${code}`)}`);
  const userId = session.user.id;
  const { t, locale } = await getT();

  const team = isInviteCode(code)
    ? await prisma.team.findUnique({
        where: { inviteCode: code },
        select: {
          id: true,
          name: true,
          extraSteamIds: true,
          members: {
            orderBy: { joinedAt: "asc" },
            select: { id: true, userId: true, steamId: true, user: { select: { name: true, image: true, steamId: true } } },
          },
        },
      })
    : null;
  if (!team)
    return <Notice title={t("teamSquad.join.bad")} body={t("teamSquad.join.badBody")} action={{ href: "/team?all=1", label: t("teamSquad.join.myTeams") }} />;

  const eyebrow = t("teamSquad.join.eyebrow");
  if (team.members.some((m) => m.userId === userId)) {
    return (
      <Notice
        eyebrow={eyebrow}
        title={team.name}
        body={t("teamSquad.join.already")}
        action={{ href: `/team/${team.id}`, label: t("teamSquad.join.open") }}
        main
      />
    );
  }
  if (team.members.length >= MAX_MEMBERS) {
    return (
      <Notice
        eyebrow={team.name}
        title={t("teamSquad.join.full")}
        body={t("teamSquad.join.fullBody", { n: team.members.length })}
        action={{ href: "/team?all=1", label: t("teamSquad.join.myTeams") }}
      />
    );
  }
  const [teams, user, guess] = await Promise.all([
    prisma.teamMember.count({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } }),
    guessMemberSteamId(prisma, userId),
  ]);
  if (teams >= MAX_TEAMS_PER_USER) {
    return (
      <Notice
        eyebrow={team.name}
        title={t("teamSquad.join.tooMany", { n: teams })}
        body={t("teamSquad.join.tooManyBody")}
        action={{ href: "/team?all=1", label: t("teamSquad.join.myTeams") }}
      />
    );
  }

  const steamOf = (m: (typeof team.members)[number]) => m.steamId ?? m.user.steamId;
  const taken = new Set(team.members.map(steamOf));
  const free = team.extraSteamIds.filter((id) => !taken.has(id));
  const names = await inGameNames(prisma, [...team.members.flatMap((m) => steamOf(m) ?? []), ...free]);
  const known = user?.steamId ?? guess;
  const invited = gracz && isSteamId64(gracz) ? gracz : null;
  const preset = [invited, known].find((id) => id != null && free.includes(id)) ?? null;
  // Somebody the demos already know under another account has nothing to pick.
  const mayPick = known === null || preset !== null;
  const players: JoinPlayer[] = [
    ...team.members.map((m) => ({
      key: m.id,
      name: m.user.name ?? names.get(steamOf(m) ?? "") ?? t("common.noName"),
      image: m.user.image,
      steamId: null,
    })),
    ...free.flatMap((id) => (names.has(id) ? [{ key: id, name: names.get(id)!, image: null, steamId: mayPick ? id : null }] : [])),
  ];

  return (
    <Studio inset className="mx-auto max-w-md">
      <header className="px-4 py-6 text-center sm:px-6">
        <p className="text-sm text-[var(--text-secondary)]">{eyebrow}</p>
        <h1 className="mt-1 break-words font-display text-3xl font-bold leading-tight">{team.name}</h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          {preset === null && mayPick && players.some((p) => p.steamId)
            ? t("teamSquad.join.pick")
            : t(`teamSquad.join.members.${pluralForm(locale, players.length)}`, { n: players.length })}
        </p>
      </header>
      <JoinForm code={code} players={players} preset={preset} />
    </Studio>
  );
}

/** Every state without a "join" button: what happened and the one way out. */
function Notice({
  eyebrow,
  title,
  body,
  action,
  main = false,
}: {
  eyebrow?: string;
  title: string;
  body: string;
  action: { href: string; label: string };
  /** The way out is what the visitor came for. */
  main?: boolean;
}) {
  return (
    <Studio inset className="mx-auto max-w-md">
      <div className="px-4 py-10 text-center sm:px-6">
        {eyebrow && <p className="text-sm text-[var(--text-secondary)]">{eyebrow}</p>}
        <h1 className="mt-1 break-words font-display text-2xl font-bold leading-tight">{title}</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">{body}</p>
        <Link href={action.href} className={buttonVariants({ variant: main ? "cta" : "secondary", className: "mt-6" })}>
          {action.label}
        </Link>
      </div>
    </Studio>
  );
}
