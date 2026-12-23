import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { matchesParams } from "@/components/match-list/format";
import { MatchList } from "@/components/match-list/match-list";
import { GettingStarted } from "@/components/onboarding/getting-started";
import { Studio, StudioHeader } from "@/components/studio";
import { InfoPopover, LinkTabs, buttonVariants } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { getMatchList, getQueueItems, type MatchList as MatchListData } from "@/lib/library";
import { formatLimit, getPlanUsage, type PlanUsage } from "@/lib/limits";
import { demoRetention, isR2Enabled } from "@/lib/storage/demo-store";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";

type SearchParams = Record<"map" | "page" | "select", string | string[] | undefined>;

export default async function MatchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { map, page } = matchesParams(params);
  // Old links from the browser extension: the FACEIT history is on Add matches now.
  if (typeof params.select === "string") redirect(`/upload?tab=faceit&select=${encodeURIComponent(params.select)}`);
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user?.id) redirect("/login");

  const [{ t }, list, queue, usage] = await Promise.all([
    getT(),
    getMatchList(prisma, { userId: user.id, steamId: user.steamId ?? null, map, page }),
    getQueueItems(prisma, user.id),
    getPlanUsage(user.id),
  ]);
  // Later pages are for looking back: uploads in progress stay on the first one.
  const pending = list.page === 1 ? queue : [];
  const empty = list.all === 0 && queue.length === 0;

  const averages = list.summary.total > 0 && <Averages summary={list.summary} map={map} steamLinked={Boolean(user.steamId)} t={t} />;
  return (
    // `relative` keeps the absolutely placed screen-reader texts below inside the app's scroll area.
    <Studio className="relative">
      <StudioHeader
        title={t("matchList.title")}
        meta={
          <>
            <span className="max-md:hidden">{averages}</span>
            <Link href="/upload" className={cn(buttonVariants({ variant: "cta" }), "max-sm:h-11")}>
              <Plus className="h-4 w-4" aria-hidden />
              {t("matchList.add")}
            </Link>
          </>
        }
      />
      {averages && <div className="border-b border-[var(--border)] px-3 py-2.5 md:hidden">{averages}</div>}
      <div className="flex items-center gap-x-3 border-b border-[var(--border)] pr-3 sm:pr-5">
        <LinkTabs
          label={t("matchList.title")}
          className="border-b-0 sm:px-2"
          items={[
            {
              href: "/matches",
              active: true,
              label: (
                <>
                  {t("matchList.mine")}
                  <span className="font-mono text-xs tabular-nums text-[var(--accent-hover)]">{list.all}</span>
                </>
              ),
            },
            { href: "/team", active: false, label: t("matchList.team") },
          ]}
        />
        <div className="ml-auto flex items-center gap-x-3 py-1">
          <Usage usage={usage} t={t} />
        </div>
      </div>
      {/* A new player starts with the three steps (S21) instead of an empty list. */}
      {empty ? (
        <GettingStarted faceit={!user.faceitId} />
      ) : (
        <MatchList list={list} pending={pending} map={map} keptLimit={formatLimit(usage.limits.keptDemos)} />
      )}
    </Studio>
  );
}

const NUMBER = "font-mono font-semibold tabular-nums text-[var(--text-primary)]";

/** "55% wygranych  rating 1.12  ADR 81.4" over the player's matches, named when they are of one map. */
function Averages({
  summary,
  map,
  steamLinked,
  t,
}: {
  summary: MatchListData["summary"];
  map?: string;
  steamLinked: boolean;
  t: TFunction;
}) {
  if (!steamLinked) {
    return (
      <>
        <Link href="/settings" className="font-semibold text-[var(--accent-hover)] hover:underline">
          {t("matchList.linkSteam")}
        </Link>{" "}
        {t("matchList.linkSteamHint")}
      </>
    );
  }
  if (summary.played === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-4 text-[13px] text-[var(--text-tertiary)]">
      {map && <b className="font-semibold text-[var(--accent-hover)]">{mapDisplayName(map)}</b>}
      <span>
        <b className={NUMBER}>{Math.round((summary.wins / summary.played) * 100)}%</b> {t("matchList.wins")}
      </span>
      <span>
        {t("matchList.rating")} <b className={NUMBER}>{summary.rating.toFixed(2)}</b>
      </span>
      <span>
        {t("matchList.adr")} <b className={NUMBER}>{summary.adr.toFixed(1)}</b>
      </span>
    </span>
  );
}

function Usage({ usage, t }: { usage: PlanUsage; t: TFunction }) {
  const usedUp = usage.remaining === 0;
  return (
    <div data-testid="plan-usage" className="flex items-center gap-x-3 whitespace-nowrap text-[13px] text-[var(--text-tertiary)]">
      {/* A limit worth watching: always on a wide screen, on a phone once it is used up. */}
      {Number.isFinite(usage.limit) && (
        <span className={cn(!usedUp && "max-md:hidden")}>
          {t("matchList.usage")}{" "}
          <b className={cn(NUMBER, usedUp && "text-[var(--warning)]")}>
            {usage.used}/{formatLimit(usage.limit)}
          </b>
        </span>
      )}
      <InfoPopover label={t("matchList.info")}>
        <p className="mb-2">{t("matchList.usageInfo")}</p>
        <p className="mb-2">
          {t("matchList.usage")}{" "}
          <b className={NUMBER}>
            {usage.used}/{formatLimit(usage.limit)}
          </b>
          <br />
          {t("matchList.kept")}{" "}
          <b className={NUMBER}>
            {usage.keptDemos}/{formatLimit(usage.limits.keptDemos)}
          </b>
        </p>
        <p className="mb-2">{t(demoRetention() === "keep" ? "matchList.demosStay" : "matchList.demosDeleted")}</p>
        {isR2Enabled() && <p className="mb-2">{t("matchList.usageR2")}</p>}
        <Link href="/billing" className="inline-block font-semibold text-[var(--accent-hover)] hover:underline">
          {t("matchList.plan")}
        </Link>
      </InfoPopover>
    </div>
  );
}
