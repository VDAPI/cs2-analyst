import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, isSteamLoginEnabled } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { withCallback } from "@/lib/safe-callback";
import { MAX_MEMBERS, isInviteCode, isSteamId64 } from "@/lib/team/roster";
import { buttonVariants } from "@/components/ui";
import { AuthLink, AuthShell, AuthTitle } from "@/components/auth/auth-shell";
import { Consent } from "@/components/auth/consent";
import { SteamLoginButton } from "@/components/auth/steam-login";
import { JoinForm } from "@/components/team/squad/join-form";
import { JoinTeamForm } from "@/components/team/team-forms";
import { joinChoices } from "@/lib/team/squad-load";
import { cn } from "@/lib/utils/cn";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.inviteMetaTitle"), robots: { index: false } };
}

interface Props {
  params: Promise<{ code: string }>;
  /** `?gracz=<SteamID>`: the invite was sent to this player of the roster. */
  searchParams: Promise<{ gracz?: string | string[] }>;
}

/**
 * /team/join/<code> — the invite link. Public (src/middleware.ts lets it
 * through), so a new player sees which team before making an account; whoever
 * holds the code reads the team's name and nothing else.
 */
export default async function JoinTeamPage({ params, searchParams }: Props) {
  const [{ code }, { gracz }] = await Promise.all([params, searchParams]);
  const invited = typeof gracz === "string" && isSteamId64(gracz) ? gracz : null;
  const { t } = await getT();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const team = isInviteCode(code)
    ? await prisma.team.findUnique({
        where: { inviteCode: code },
        select: { id: true, name: true, tag: true, members: { select: { userId: true } } },
      })
    : null;

  const homeLink = (
    <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "h-11 w-full text-[var(--text-primary)]")}>
      {t("auth.home")}
    </Link>
  );

  if (!team) {
    return (
      <AuthShell>
        <div className="space-y-3">
          <AuthTitle>{t("auth.inviteBadTitle")}</AuthTitle>
          <p className="text-[13px] text-[var(--text-secondary)]">{t("auth.inviteBad")}</p>
          {homeLink}
        </div>
      </AuthShell>
    );
  }
  if (userId && team.members.some((m) => m.userId === userId)) redirect(`/team/${team.id}`);

  const here = `/team/join/${code}${invited ? `?gracz=${invited}` : ""}`;
  const pick = userId ? await joinChoices(prisma, team.id, userId, invited) : null;
  const badge = team.tag || team.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <AuthShell>
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="grid h-12 min-w-12 shrink-0 place-items-center rounded-xl bg-[var(--accent-muted)] px-1.5 font-display text-lg font-semibold text-[var(--accent)]"
          >
            {badge}
          </span>
          <div className="min-w-0 break-words">
            <AuthTitle>{t("auth.inviteTitle", { team: team.name })}</AuthTitle>
          </div>
        </div>

        {team.members.length >= MAX_MEMBERS ? (
          <>
            <p className="text-[13px] text-[var(--text-secondary)]">{t("auth.inviteFull")}</p>
            {homeLink}
          </>
        ) : userId ? (
          <>
            <p className="truncate text-[13px] text-[var(--text-secondary)]">
              {t("auth.inviteAccount", { name: session.user.name || session.user.email || "" })}
            </p>
            {pick ? (
              <div className="-mx-4 -mb-4 md:-mx-6 md:-mb-6">
                <JoinForm code={code} players={pick.players} preset={pick.preset} />
              </div>
            ) : (
              <div className="[&_button]:h-12 [&_button]:w-full">
                <JoinTeamForm initialCode={code} compact />
              </div>
            )}
          </>
        ) : (
          <>
            <Link href={withCallback("/register", here)} className={cn(buttonVariants({ variant: "cta", size: "lg" }), "w-full")}>
              {t("auth.inviteRegister")}
            </Link>
            {isSteamLoginEnabled() && (
              <>
                <SteamLoginButton callback={here} />
                <Consent />
              </>
            )}
            <p className="-mb-2 text-center text-[13px] text-[var(--text-tertiary)]">
              {t("auth.haveAccount")} <AuthLink href={withCallback("/login", here)}>{t("auth.signIn")}</AuthLink>
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
