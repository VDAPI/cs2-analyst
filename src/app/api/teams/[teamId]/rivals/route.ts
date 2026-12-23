import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext, withTeamLock } from "@/lib/team/load";
import { DRAFT_NAME, findSameRival, lineupName, rivalNameFromFiles } from "@/lib/team/rival-demos";
import { MAX_RIVAL_PLAYERS, TEAM_NAME_MAX, canManageRivals, isSteamId64 } from "@/lib/team/roster";
import { getLocale } from "@/lib/i18n/server";

interface Props {
  params: Promise<{ teamId: string }>;
}

const schema = z.union([
  z.object({
    name: z.string().trim().min(1).max(TEAM_NAME_MAX),
    steamIds: z.array(z.string().trim().refine(isSteamId64)).min(1).max(MAX_RIVAL_PLAYERS),
  }),
  z.object({
    name: z.string().trim().max(TEAM_NAME_MAX).optional(),
    /** A match in a member's library: the rival = the players who finished on `side`. */
    fromMatchId: z.string().min(1),
    side: z.enum(["CT", "T"]),
  }),
  z.object({
    name: z.string().trim().max(TEAM_NAME_MAX).optional(),
    /** Names of the demo files about to be uploaded: the players come out of the demos. */
    files: z.array(z.string().max(255)).min(1).max(100),
  }),
]);

/**
 * POST /api/teams/[teamId]/rivals — a new rival: from SteamIDs, from one side
 * of a match, or empty and waiting for demos. When the team already has a
 * rival with (nearly) the same players, answers with that one:
 * `{ id, existed: true }`, even at the rival limit.
 */
export async function POST(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageRivals(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  let name: string;
  let steamIds: string[] = [];
  if ("fromMatchId" in body.data) {
    const match = await prisma.match.findFirst({
      where: { id: body.data.fromMatchId, upload: { userId: { in: ctx.memberUserIds }, deletedAt: null } },
      select: { players: { select: { steamId: true, name: true, team: true } } },
    });
    if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const side = body.data.side;
    const players = match.players.filter((p) => p.team === side);
    if (players.length === 0) return NextResponse.json({ error: "No players" }, { status: 400 });
    steamIds = players.map((p) => p.steamId).slice(0, MAX_RIVAL_PLAYERS);
    name = body.data.name || lineupName(players.map((p) => p.name));
  } else if ("files" in body.data) {
    name = body.data.name || rivalNameFromFiles(body.data.files, [ctx.team.name, ctx.team.tag]) || DRAFT_NAME[await getLocale()];
  } else {
    name = body.data.name;
    steamIds = [...new Set(body.data.steamIds)];
  }

  const { limits, paid } = await loadTeamAccess(prisma, teamId);
  // Looked up and counted under the team lock: parallel creates could all pass an early check.
  const userId = session.user.id;
  const result = await withTeamLock(prisma, teamId, async (tx) => {
    const rivals = await tx.teamRival.findMany({ where: { teamId }, select: { id: true, steamIds: true } });
    const same = findSameRival(steamIds, rivals);
    if (same) return { id: same.id, existed: true };
    if (rivals.length >= limits.rivals) return null;
    return tx.teamRival.create({ data: { teamId, name, steamIds, createdById: userId }, select: { id: true } });
  });
  if (!result) return NextResponse.json({ error: "Rival limit", max: limits.rivals, upgrade: !paid }, { status: 409 });
  return NextResponse.json(result);
}
