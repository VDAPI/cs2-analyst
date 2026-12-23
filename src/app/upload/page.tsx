import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { FaceitTab } from "@/components/import/faceit-tab";
import { PremierTab } from "@/components/import/premier-tab";
import { Studio, StudioHeader } from "@/components/studio";
import { LinkTabs } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { activeUploadId, FACEIT_UPLOAD_INCLUDE, faceitDownloadsEnabled } from "@/lib/faceit/analyze";
import { getT } from "@/lib/i18n/server";
import { loadFaceitRows, loadPremierRows } from "@/lib/import/load";
import { importTab, isOpen, type ImportState, type ImportTab } from "@/lib/import/status";
import { getPlanUsage, type PlanUsage } from "@/lib/limits";
import { faceitOwnScore } from "@/lib/match-score";
import { steamHistoryAvailable } from "@/lib/steam/match-history";
import { activeSteamUploadId, STEAM_UPLOAD_INCLUDE } from "@/lib/steam/premier";
import { folderOptions, userFolders } from "@/lib/team/folders";
import { UploadClient, type FaceitSlot, type SteamSlot } from "./upload-client";

interface Query {
  tab?: string;
  /** FaceitMatch.id picked on FACEIT (browser extension). */
  select?: string;
  faceit?: string;
  steam?: string;
  keep?: string;
  kind?: string;
  folder?: string;
}

/** "Add matches": one screen for FACEIT, Premier and .dem files. */
export default async function AddMatchesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [session, query, { t }] = await Promise.all([getServerSession(authOptions), searchParams, getT()]);
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const [user, usage] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        faceitId: true,
        faceitNickname: true,
        lastFaceitSync: true,
        steamId: true,
        steamAuthCode: true,
        lastSteamSync: true,
      },
    }),
    getPlanUsage(userId),
  ]);
  const [faceitRows, premierRows] = await Promise.all([
    loadFaceitRows(userId, query.select),
    loadPremierRows(userId, user?.steamId ?? null),
  ]);
  const tab = importTab(query, Boolean(user?.faceitId));
  const label = (text: string, rows: Array<{ state: ImportState }>) => {
    const n = rows.filter((r) => isOpen(r.state)).length;
    return (
      <>
        {text}
        {n > 0 && <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{n}</span>}
      </>
    );
  };
  const tabs: Array<{ id: ImportTab; label: React.ReactNode }> = [
    { id: "faceit", label: label("FACEIT", faceitRows) },
    { id: "premier", label: label("Premier", premierRows) },
    { id: "file", label: t("addMatches.file") },
  ];

  return (
    <Studio>
      <StudioHeader title={t("addMatches.title")} />
      <LinkTabs
        label={t("addMatches.title")}
        className="px-1 sm:px-3"
        items={tabs.map((item) => ({ href: `/upload?tab=${item.id}`, label: item.label, active: item.id === tab }))}
      />
      {tab === "faceit" && (
        <FaceitTab
          key={query.select ?? ""}
          rows={faceitRows}
          nickname={user?.faceitNickname ?? null}
          linked={Boolean(user?.faceitId)}
          lastSync={user?.lastFaceitSync?.toISOString() ?? null}
          downloads={faceitDownloadsEnabled()}
          remaining={usage.remaining}
          limit={usage.limit}
          batchSize={usage.limits.batchSize}
          selected={query.select ?? null}
        />
      )}
      {tab === "premier" && (
        <PremierTab
          rows={premierRows}
          steamLinked={Boolean(user?.steamId)}
          historyAvailable={steamHistoryAvailable()}
          historyOn={Boolean(user?.steamAuthCode)}
          lastSync={user?.lastSteamSync?.toISOString() ?? null}
          remaining={usage.remaining}
          limit={usage.limit}
        />
      )}
      {tab === "file" && <FileTab userId={userId} query={query} usage={usage} />}
    </Studio>
  );
}

/**
 * Files. `?faceit=<id>,<id>` / `?steam=` list those matches, each with its own
 * drop slot, so the uploaded demo is linked to the match.
 */
async function FileTab({ userId, query, usage }: { userId: string; query: Query; usage: PlanUsage }) {
  const ids = (list?: string) => (list ?? "").split(",").filter(Boolean).slice(0, 50);
  const faceitIds = ids(query.faceit);
  const steamIds = ids(query.steam);
  const [faceitMatches, steamMatches, folders] = await Promise.all([
    faceitIds.length > 0
      ? prisma.faceitMatch.findMany({
          where: { id: { in: faceitIds }, userId },
          include: FACEIT_UPLOAD_INCLUDE,
          orderBy: { date: "desc" },
        })
      : [],
    steamIds.length > 0
      ? prisma.steamMatch.findMany({
          where: { id: { in: steamIds }, userId },
          include: STEAM_UPLOAD_INCLUDE,
          orderBy: { createdAt: "desc" },
        })
      : [],
    userFolders(prisma, userId).then(folderOptions),
  ]);
  const faceitSlots: FaceitSlot[] = faceitMatches
    .filter((fm) => !activeUploadId(fm))
    .map((fm) => ({
      id: fm.id,
      map: fm.map,
      score: faceitOwnScore(fm.score, fm.result),
      date: fm.date.toISOString(),
      faceitUrl: fm.faceitUrl,
    }));
  const steamSlots: SteamSlot[] = steamMatches
    .filter((sm) => !activeSteamUploadId(sm))
    .map((sm) => ({ id: sm.id, shareCode: sm.shareCode }));

  return (
    <UploadClient
      key={`${query.faceit ?? ""}|${query.steam ?? ""}`}
      faceitSlots={faceitSlots}
      steamSlots={steamSlots}
      defaultKeepDemo={query.keep === "1"}
      maxFiles={Math.min(usage.limits.uploadFiles, usage.remaining)}
      remaining={usage.remaining}
      monthlyLimit={usage.limit}
      folders={folders}
      defaultKind={query.kind === "team" ? "TEAM" : "PLAYER"}
      defaultFolderId={folders.some((f) => f.id === query.folder) ? query.folder! : ""}
    />
  );
}
