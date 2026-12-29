import type { PrismaClient } from "@prisma/client";
import { getLiveAccess } from "@/lib/live/access";
import { liveStripRows } from "@/lib/live/strip";
import { LiveStripRows } from "./live-strip-rows";

/** The team's sessions going on now; it notices by itself when one starts or ends. The viewer is in the team (checked by the page). */
export async function TeamLiveStrip({ prisma, teamId, matchId }: { prisma: PrismaClient; teamId: string; matchId?: string }) {
  const rows = await liveStripRows(prisma, teamId, matchId).catch(() => []);
  return <LiveStripRows teamId={teamId} matchId={matchId} initial={rows} />;
}

/** The same on a match's own page; nothing when the match isn't a team's. */
export async function MatchLiveStrip({ prisma, userId, matchId }: { prisma: PrismaClient; userId: string; matchId: string }) {
  const access = await getLiveAccess(prisma, userId, matchId);
  return access && <TeamLiveStrip prisma={prisma} teamId={access.team.id} matchId={matchId} />;
}
