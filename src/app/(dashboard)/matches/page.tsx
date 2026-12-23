import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { matchesParams } from "@/components/match-list/format";
import { MapFilter } from "@/components/match-list/map-filter";
import { MatchList } from "@/components/match-list/match-list";
import { GettingStarted } from "@/components/onboarding/getting-started";
import { InfoPopover, PageHeader, buttonVariants } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { getMatchList, getQueueItems, type MatchList as MatchListData } from "@/lib/library";
import { formatLimit, getPlanUsage, type PlanUsage } from "@/lib/limits";
import { demoRetention, isR2Enabled } from "@/lib/storage/demo-store";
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
  const empty = list.summary.total === 0 && queue.length === 0;

  return (
    // `relative` keeps the absolutely placed screen-reader texts below inside the app's scroll area.
    <div className="relative space-y-5">
      <PageHeader
        title={t("matchList.title")}
        description={list.summary.total > 0 && <Averages summary={list.summary} steamLinked={Boolean(user.steamId)} t={t} />}
        actions={
          <>
            <Usage usage={usage} t={t} />
            <Link href="/upload" className={cn(buttonVariants({ variant: "cta" }), "max-sm:h-12 max-sm:w-full")}>
              <Plus className="h-4 w-4" aria-hidden />
              {t("matchList.add")}
            </Link>
          </>
        }
      />

      {/* A new player starts with the three steps (S21) instead of an empty list. */}
      {empty ? (
        <GettingStarted faceit={!user.faceitId} />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-1">
            <nav aria-label={t("matchList.title")} className="flex items-center gap-1 text-sm font-medium">
              <Link
                href="/matches"
                aria-current="page"
                className="flex h-10 items-center gap-2 rounded-lg bg-[var(--surface-3)] px-3.5 font-semibold text-[var(--text-primary)] shadow-[inset_0_-2px_var(--accent)] max-md:h-11"
              >
                {t("matchList.mine")}
                <span className="font-mono text-xs tabular-nums text-[var(--accent-hover)]">{list.summary.total}</span>
              </Link>
              <Link
                href="/team"
                className="flex h-10 items-center rounded-lg px-3.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] max-md:h-11"
              >
                {t("matchList.team")}
              </Link>
            </nav>
            {(list.maps.length > 1 || map) && <MapFilter maps={list.maps} value={map} />}
          </div>
          <MatchList list={list} pending={pending} map={map} keptLimit={formatLimit(usage.limits.keptDemos)} />
        </div>
      )}

    </div>
  );
}

const NUMBER = "font-mono font-semibold tabular-nums text-[var(--text-primary)]";

/** "55% wygranych  rating 1.12  ADR 81.4" over all the player's matches. */
function Averages({ summary, steamLinked, t }: { summary: MatchListData["summary"]; steamLinked: boolean; t: TFunction }) {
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
  return (
    <div data-testid="plan-usage" className="flex items-center gap-x-4 text-[13px] text-[var(--text-tertiary)] md:mr-2">
      <span>
        {t("matchList.usage")}{" "}
        <b className={cn(NUMBER, usage.remaining === 0 && "text-[var(--warning)]")}>
          {usage.used}/{formatLimit(usage.limit)}
        </b>
      </span>
      <span className="max-md:hidden">
        {t("matchList.kept")}{" "}
        <b className={NUMBER}>
          {usage.keptDemos}/{formatLimit(usage.limits.keptDemos)}
        </b>
      </span>
      <InfoPopover className="-ml-1" label={t("matchList.info")}>
        <p className="mb-2">{t("matchList.usageInfo")}</p>
        <p className="mb-2 md:hidden">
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
