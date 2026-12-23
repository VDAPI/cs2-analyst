import Link from "next/link";
import type { PrismaClient } from "@prisma/client";
import { buttonVariants } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { getLiveAccess } from "@/lib/live/access";
import { teamSessions } from "@/lib/live/session";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { LiveDot } from "./live-dot";

/** "kuba prowadzi · Mirage [Dołącz]": the team's sessions going on now. The viewer is in the team (checked by the page). */
export async function TeamLiveStrip({ prisma, teamId, matchId }: { prisma: PrismaClient; teamId: string; matchId?: string }) {
  const all = await teamSessions(teamId).catch(() => []);
  const sessions = matchId ? all.filter((s) => s.matchId === matchId) : all;
  if (sessions.length === 0) return null;
  const { t } = await getT();
  const matches = await prisma.match.findMany({ where: { id: { in: sessions.map((s) => s.matchId) } }, select: { id: true, map: true } });
  return (
    <>
      {matches.map((m) => (
        <div
          key={m.id}
          className="flex min-h-14 items-center gap-3 rounded-xl border border-[var(--border-active)] bg-[var(--surface-3)] py-1.5 pl-4 pr-1.5 text-sm"
        >
          <LiveDot />
          <span className="min-w-0 flex-1 truncate">
            {t("replay2d.live.leads", { name: sessions.find((s) => s.matchId === m.id)?.leader.name ?? "?" })}
            {!matchId && <span className="text-[var(--text-secondary)]"> · {mapDisplayName(m.map)}</span>}
          </span>
          <Link href={`/replay/${m.id}?live=1`} className={buttonVariants({ variant: "cta" })}>
            {t("replay2d.live.join")}
          </Link>
        </div>
      ))}
    </>
  );
}

/** The same on a match's own page; nothing when the match isn't a team's. */
export async function MatchLiveStrip({ prisma, userId, matchId }: { prisma: PrismaClient; userId: string; matchId: string }) {
  const access = await getLiveAccess(prisma, userId, matchId);
  return access && <TeamLiveStrip prisma={prisma} teamId={access.team.id} matchId={matchId} />;
}
