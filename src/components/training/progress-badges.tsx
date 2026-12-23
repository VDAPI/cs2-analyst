import { BadgeList } from "@/components/progress/badge-grid";
import { computeBadges } from "@/lib/progress/badges";
import { loadMatchLog } from "@/lib/progress/match-log";
import type { TrainingContext } from "./context";
import { ShutPanel } from "./progress-panel";

/** Badges look at every match, so they come after the rest of the tab instead of holding it up. */
export async function ProgressBadges({ ctx, goals }: { ctx: TrainingContext; goals: string[] }) {
  const { t, data, userId } = ctx;
  const matches = data.playerMatches > data.matches.length ? await loadMatchLog(userId, data.steamId) : data.matches;
  // Earned first, then the closest ones.
  const badges = computeBadges(matches, goals).sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress - a.progress);
  return (
    <ShutPanel id="training.badges" title={t("trening.postep.badges")} summary={`${badges.filter((b) => b.earned).length}/${badges.length}`}>
      <BadgeList badges={badges} className="@[60rem]/studio:grid-cols-2" />
    </ShutPanel>
  );
}
