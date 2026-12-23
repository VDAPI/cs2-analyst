import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { ChevronRight } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { listUserTeams } from "@/lib/team/load";
import { Studio, StudioHeader } from "@/components/studio";
import { Badge, InfoPopover } from "@/components/ui";
import { CreateTeamForm, JoinTeamForm } from "@/components/team/team-forms";
import { ROLE_KEY } from "@/components/team/labels";

interface Props {
  searchParams: Promise<{ all?: string }>;
}

const HEADING = "font-display text-[17px] font-semibold leading-tight";

/** /team — one team: straight to its overview; several: pick one; none (or `?all=1`): start or join one. */
export default async function TeamsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { all } = await searchParams;
  const { t, locale } = await getT();
  const teams = await listUserTeams(prisma, session.user.id);
  if (teams.length === 1 && !all) redirect(`/team/${teams[0].team.id}`);

  return (
    <Studio>
      <StudioHeader
        title={<span className="normal-case tracking-[0.02em]">{t(teams.length > 0 ? "teamOverview.teams" : "team.title")}</span>}
        meta={
          <InfoPopover label={t("team.howTitle")}>
            <ul className="list-disc space-y-1 pl-4">
              <li>{t("team.how1")}</li>
              <li>{t("team.how2")}</li>
              <li>{t("team.how3")}</li>
              <li>{t("team.how4")}</li>
            </ul>
          </InfoPopover>
        }
      />
      {teams.length > 0 ? (
        <ul className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
          {teams.map(({ team, role }) => (
            <li key={team.id}>
              <Link
                href={`/team/${team.id}`}
                className="flex min-h-16 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-lg font-semibold leading-tight">{team.name}</span>
                  <span className="text-[13px] text-[var(--text-secondary)]">
                    {t(`teamOverview.members.${pluralForm(locale, team._count.members)}`, { n: team._count.members })} ·{" "}
                    {t(`teamOverview.rivalCount.${pluralForm(locale, team._count.rivals)}`, { n: team._count.rivals })}
                  </span>
                </span>
                <Badge variant="neutral">{t(ROLE_KEY[role])}</Badge>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.noTeam")}</p>
      )}
      <div className="grid gap-px bg-[var(--border)] @[52rem]/studio:grid-cols-2">
        <section aria-labelledby="nowa-druzyna" className="space-y-3 bg-[var(--surface-1)] px-3 py-5 sm:px-5">
          <h2 id="nowa-druzyna" className={HEADING}>
            {t("team.createTitle")}
          </h2>
          <CreateTeamForm />
        </section>
        <section aria-labelledby="dolacz" className="space-y-3 bg-[var(--surface-1)] px-3 py-5 sm:px-5">
          <h2 id="dolacz" className={HEADING}>
            {t("team.joinTitle")}
          </h2>
          <JoinTeamForm />
        </section>
      </div>
    </Studio>
  );
}
