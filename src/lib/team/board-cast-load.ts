/** Who can be put into a tactic, from the DB: the five of the team's newest match, the bench, and what each of them usually does. */
import type { PrismaClient } from "@prisma/client";
import { boardNick, type BoardCast, type CastPlayer, type CastRole } from "./board-cast";
import type { BoardData, BoardSide } from "./board";
import { fiveOf } from "./board-sources";
import { findTeamMatches, type TeamContext } from "./load";
import { inGameNames, loadSideRoles } from "./squad-load";

/** Matches the usual roles come from. */
const ROLE_MATCHES = 10;

export async function loadCast(prisma: PrismaClient, ctx: TeamContext, side: BoardSide | null, source: BoardData["source"]): Promise<BoardCast & { steamIds: Record<string, string> }> {
  const heads = await findTeamMatches(prisma, ctx, ROLE_MATCHES);
  const [last] = heads;
  const five = last ? await fiveOf(prisma, last) : [];
  const [names, played] = await Promise.all([
    inGameNames(prisma, ctx.roster.filter((id) => !five.some((p) => p.steamId === id))),
    source ? prisma.matchPlayer.findMany({ where: { matchId: source.matchId }, select: { steamId: true, name: true } }) : [],
  ]);
  const bench = [...names].map(([steamId, name]) => ({ steamId, name }));
  const ours = [...five, ...bench];
  const [usual, there] = await Promise.all([
    loadSideRoles(prisma, heads.map((m) => m.id), ours.map((p) => p.steamId)),
    source ? loadSideRoles(prisma, [source.matchId], played.map((p) => p.steamId)) : null,
  ]);
  const top = (roles: ReturnType<typeof usual>): CastRole | null => {
    const first = side && roles[side][0];
    return first && first.role !== "support" ? { role: first.role, site: first.site } : null;
  };
  const player = (p: { steamId: string; name: string }): CastPlayer => ({ name: boardNick(p.name), role: top(usual(p.steamId)) });
  return {
    five: five.map(player),
    bench: bench.map(player),
    slots: Object.fromEntries(played.flatMap((p) => { const role = there && top(there(p.steamId)); return role ? [[boardNick(p.name), role]] : []; })),
    steamIds: Object.fromEntries(ours.map((p) => [p.steamId, boardNick(p.name)])),
  };
}

/** Every nick the rivals' players have used in the demos we have, by rival. */
export async function rivalNicks(prisma: PrismaClient, rivals: Array<{ id: string; steamIds: string[] }>): Promise<Map<string, string[]>> {
  const ids = [...new Set(rivals.flatMap((r) => r.steamIds))];
  const rows = ids.length > 0 ? await prisma.matchPlayer.findMany({ where: { steamId: { in: ids } }, distinct: ["steamId", "name"], select: { steamId: true, name: true } }) : [];
  return new Map(rivals.map((r) => [r.id, rows.filter((p) => r.steamIds.includes(p.steamId)).map((p) => boardNick(p.name))]));
}
