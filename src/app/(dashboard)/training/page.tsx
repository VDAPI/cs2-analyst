import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Dumbbell, Undo2, Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { EmptyState, LinkTabs, buttonVariants } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { AdviceTab } from "@/components/training/advice-tab";
import { TRAINING_TABS, trainingHref, type TrainingContext, type TrainingTab } from "@/components/training/context";
import { ProgressTab } from "@/components/training/progress-tab";
import { TodayPlayer } from "@/components/training/today-player";
import { TodayTab } from "@/components/training/today-tab";
import { PLAN_WINDOW } from "@/lib/coach/plan";
import { loadProgress } from "@/lib/progress/load";

interface Props {
  searchParams: Promise<Record<string, string | undefined>>;
}

const LINK =
  "inline-flex min-h-8 items-center gap-1.5 font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11";

const isTab = (v: string | undefined): v is TrainingTab => (TRAINING_TABS as readonly string[]).includes(v ?? "");

/**
 * Training: what to do today, the week's three pieces of advice, and whether it
 * works. One screen in place of /coach, /training and /progress, whose
 * addresses redirect here.
 */
export default async function TrainingPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const query = await searchParams;
  const { t, locale } = await getT();
  const tab: TrainingTab = isTab(query.tab) ? query.tab : "dzis";

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { steamId: true, faceitNickname: true } });
  const who = { userId, sessionSteamId: user?.steamId, faceitNickname: user?.faceitNickname };
  const data = await loadProgress(prisma, { ...who, requested: query.player, limit: PLAN_WINDOW });
  const { steamId } = data;

  if (data.totalMatches === 0) {
    return (
      <Studio>
        <StudioHeader title={t("trening.title")} />
        <div className="p-3 sm:p-5">
          <EmptyState
            className="border-0 shadow-none"
            icon={Dumbbell}
            title={t("trening.empty")}
            action={
              <div className="flex flex-col items-center gap-3">
                <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
                  <Upload className="h-4 w-4" aria-hidden />
                  {t("trening.addMatches")}
                </Link>
                <p className="flex flex-wrap justify-center gap-x-5 text-sm">
                  <Link href="/settings" className={LINK}>
                    {t("onboarding.start.faceit")}
                  </Link>
                  <Link href="/demo" className={LINK}>
                    {t("onboarding.start.example")}
                  </Link>
                </p>
              </div>
            }
          />
        </div>
      </Studio>
    );
  }
  if (!steamId || data.matches.length === 0) {
    return (
      <Studio>
        <StudioHeader title={t("trening.title")} />
        <div className="space-y-4 p-3 sm:p-5">
          <h2 className="font-display text-lg font-semibold">{t("trening.whoAreYou")}</h2>
          <ul className="flex flex-wrap gap-2">
            {data.candidates.map((c) => (
              <li key={c.steamId}>
                <a
                  href={trainingHref(tab, { player: c.steamId, day: query.day })}
                  className="flex min-h-11 items-center gap-2 rounded-md border border-[var(--border)] px-3 text-sm hover:border-[var(--border-hover)]"
                >
                  {c.name} <span className="font-mono text-xs text-[var(--text-tertiary)]">{c.matches}</span>
                </a>
              </li>
            ))}
          </ul>
          <Link href="/settings" className={`${LINK} text-sm`}>
            {t("trening.linkSteam")}
          </Link>
        </div>
      </Studio>
    );
  }

  // Someone else's training, when we know whose account this is; otherwise the picked player is taken for the owner.
  const other = !data.own && (await loadProgress(prisma, { ...who, limit: 1 })).steamId != null;
  // Only a teammate picked by hand travels in the links; the own player is the default.
  const player = data.how === "requested" && !data.own ? steamId : undefined;
  const ctx: TrainingContext = {
    userId,
    data: { ...data, steamId },
    t,
    locale,
    query,
    href: (to, params) => trainingHref(to, { player, ...params }),
  };
  const name = data.matches[data.matches.length - 1].player.name;
  const players = data.candidates.some((c) => c.steamId === steamId) ? data.candidates : [{ steamId, name, matches: 0 }, ...data.candidates];

  return (
    <Studio>
      <StudioHeader
        title={
          other ? (
            <>
              {t("trening.title")}
              {/* On a phone the picker right beside it names the player. */}
              <span className="max-sm:sr-only">: {name}</span>
            </>
          ) : (
            t("trening.title")
          )
        }
        meta={
          <div className="flex flex-col-reverse items-end gap-x-4 sm:flex-row sm:items-center">
            {other && (
              <Link href={trainingHref(tab)} className={LINK}>
                <Undo2 className="h-4 w-4" aria-hidden />
                {t("trening.backToSelf")}
              </Link>
            )}
            {players.length > 1 ? (
              <TodayPlayer
                value={steamId}
                players={players.map((c) => ({ steamId: c.steamId, name: c.name, href: trainingHref(tab, { player: c.steamId }) }))}
              />
            ) : (
              !other && <span>{name}</span>
            )}
          </div>
        }
      />
      <LinkTabs
        label={t("trening.title")}
        className="px-1 sm:px-3"
        items={TRAINING_TABS.map((k) => ({ href: ctx.href(k), label: t(`trening.tab.${k}` as MessageKey), active: k === tab }))}
      />
      {tab === "dzis" && <TodayTab ctx={ctx} other={other} />}
      {tab === "porady" && <AdviceTab ctx={ctx} />}
      {tab === "postep" && <ProgressTab ctx={ctx} />}
    </Studio>
  );
}
