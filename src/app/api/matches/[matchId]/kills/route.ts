import { NextResponse } from "next/server";
import { getMatchAccess, roundAllowed } from "@/lib/sharing/access";
import { prisma } from "@/lib/db/prisma";
import { parseRoundParam } from "@/lib/sharing/share";
import { killsInWindows } from "@/lib/sharing/window";

interface Props {
  params: Promise<{ matchId: string }>;
}

/**
 * GET /api/matches/[matchId]/kills?round=1
 *
 * Returns kill events for a round (used by replay viewer for kill markers),
 * for a clip or moment link only those its film shows (`killsInWindows`).
 */
export async function GET(req: Request, { params }: Props) {
  const { matchId } = await params;
  // The uploader, or a share link of this match (S16).
  const access = await getMatchAccess(req, matchId);
  if (!access) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const url = new URL(req.url);
  const roundNum = parseRoundParam(url.searchParams.get("round"));
  if (roundNum == null) return NextResponse.json({ error: "Invalid round" }, { status: 400 });
  if (!roundAllowed(access, roundNum)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const round = await prisma.round.findUnique({
    where: { matchId_number: { matchId, number: roundNum } },
    include: {
      kills: {
        orderBy: { tick: "asc" },
        select: {
          tick: true,
          attackerSteamId: true,
          attackerName: true,
          victimSteamId: true,
          victimName: true,
          attackerPosX: true,
          attackerPosY: true,
          attackerPosZ: true,
          victimPosX: true,
          victimPosY: true,
          victimPosZ: true,
          weapon: true,
          headshot: true,
        },
      },
    },
  });

  if (!round) {
    return NextResponse.json({ error: "Round not found" }, { status: 404 });
  }

  const kills = round.kills.map((k) => ({
    tick: k.tick,
    attackerSteamId: k.attackerSteamId,
    attackerName: k.attackerName,
    victimSteamId: k.victimSteamId,
    victimName: k.victimName,
    attackerX: k.attackerPosX,
    attackerY: k.attackerPosY,
    attackerZ: k.attackerPosZ,
    victimX: k.victimPosX,
    victimY: k.victimPosY,
    victimZ: k.victimPosZ,
    weapon: k.weapon,
    headshot: k.headshot,
  }));

  return NextResponse.json({ kills: access.windows ? killsInWindows(kills, access.windows) : kills });
}
