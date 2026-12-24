import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { FaceitApiError } from "@/lib/faceit/api";
import { parseRoomInput } from "@/lib/scouting/analysis";
import { RoomNotFoundError, scoutRoom } from "@/lib/scouting/scout";
import { getT } from "@/lib/i18n/server";
import { rateLimit } from "@/lib/security/rate-limit-http";

const bodySchema = z.object({ room: z.string().min(1).max(500) });

/**
 * POST /api/scouting — scout a FACEIT match room.
 *
 * Body: { room: link to the room, or its match ID }.
 * Returns a ScoutReport: both rosters with level, ELO, lifetime and recent
 * form, per-map team numbers, the room's map pool and what the viewer's own demos
 * say about these players. The plan for the match is computed on the client
 * (insights.ts) so the player can switch side and map.
 */
export async function POST(req: Request) {
  const { t } = await getT();
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: t("scouting.errAuth") }, { status: 401 });
  }
  const limited = await rateLimit("scouting", session.user.id);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  const matchId = parsed.success ? parseRoomInput(parsed.data.room) : null;
  if (!matchId) {
    return NextResponse.json(
      { error: t("scouting.errLink") },
      { status: 400 }
    );
  }

  if (!process.env.FACEIT_API_KEY) {
    return NextResponse.json(
      { error: t("scouting.errKey") },
      { status: 503 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { faceitId: true, steamId: true },
  });

  try {
    const report = await scoutRoom(prisma, matchId, { userId: session.user.id, faceitId: user?.faceitId ?? null, steamId: user?.steamId ?? null });
    return NextResponse.json(report);
  } catch (err) {
    if (err instanceof RoomNotFoundError) {
      return NextResponse.json({ error: t("scouting.errNotFound") }, { status: 404 });
    }
    if (err instanceof FaceitApiError && err.status === 429) {
      return NextResponse.json(
        { error: t("scouting.errBusy") },
        { status: 503 }
      );
    }
    console.error("[scouting] failed:", matchId, err);
    return NextResponse.json({ error: t("scouting.errFaceit") }, { status: 502 });
  }
}
