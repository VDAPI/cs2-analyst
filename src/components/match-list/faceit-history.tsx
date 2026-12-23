import { FaceitHistoryPicker } from "@/components/faceit-history-picker";
import { FaceitSyncTrigger } from "@/components/faceit-sync-trigger";
import { prisma } from "@/lib/db/prisma";
import { activeUploadId, faceitDownloadsEnabled, FACEIT_UPLOAD_INCLUDE } from "@/lib/faceit/analyze";
import type { PlanUsage } from "@/lib/limits";
import { faceitOwnScore } from "@/lib/match-score";

/**
 * FACEIT history to pick matches from, under the match list. It stands on its
 * own (data included) until /upload takes it over: then only its line on the
 * page goes.
 */
export async function FaceitHistory({
  userId,
  linked,
  usage,
  preselect,
}: {
  userId: string;
  linked: boolean;
  usage: PlanUsage;
  /** FaceitMatch.id from `?select=` (browser extension, S26). */
  preselect: string | null;
}) {
  // Matches with an upload in flight stay (with their progress); analysed ones are in the list above.
  const matches = await prisma.faceitMatch.findMany({
    where: { userId, OR: [{ uploadId: null }, { upload: { matchId: null } }] },
    include: FACEIT_UPLOAD_INCLUDE,
    orderBy: { date: "desc" },
  });
  if (!linked && matches.length === 0) return null;

  return (
    <section id="faceit-history" className="scroll-mt-20 space-y-3 pt-4">
      <FaceitSyncTrigger hasFaceit={linked} />
      {matches.length > 0 && (
        <FaceitHistoryPicker
          initialSelected={preselect}
          matches={matches.map((fm) => ({
            id: fm.id,
            map: fm.map,
            score: faceitOwnScore(fm.score, fm.result),
            date: fm.date.toISOString(),
            competition: fm.competition,
            result: fm.result,
            faceitUrl: fm.faceitUrl,
            demoStatus: fm.demoStatus,
            uploadId: activeUploadId(fm),
          }))}
          downloadsEnabled={faceitDownloadsEnabled()}
          remaining={usage.remaining}
          monthlyLimit={usage.limit}
          batchSize={usage.limits.batchSize}
        />
      )}
    </section>
  );
}
