import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { loadGround } from "@/lib/scouting/ground";
import { rateLimit } from "@/lib/security/rate-limit-http";

const querySchema = z.object({
  map: z.string().regex(/^[a-z]{2}_[a-z0-9_]{1,40}$/),
  players: z.array(z.string().regex(/^7656\d{13}$/)).min(1).max(10),
});

/**
 * GET /api/scouting/ground?map=de_mirage&players=7656…,7656…
 *
 * Where these players win their duels on the map, counted from demos the
 * viewer may read (own and team matches); `ground: null` without enough of them.
 */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("scoutingGround", session.user.id);
  if (limited) return limited;
  const params = new URL(req.url).searchParams;
  const query = querySchema.safeParse({ map: params.get("map"), players: params.get("players")?.split(",") });
  if (!query.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  return NextResponse.json({ ground: await loadGround(prisma, session.user.id, query.data.map, query.data.players) });
}
