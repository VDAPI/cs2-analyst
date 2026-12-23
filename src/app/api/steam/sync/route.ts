import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { forgetSteamHistory, SteamHistoryError, syncSteamHistory } from "@/lib/steam/match-history";
import { rateLimit } from "@/lib/security/rate-limit-http";

/** POST /api/steam/sync — fetch new share codes from the Steam history (player-initiated). */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("sync", session.user.id);
  if (limited) return limited;
  try {
    const result = await syncSteamHistory(prisma, session.user.id);
    return NextResponse.json({ added: result.added });
  } catch (err) {
    if (err instanceof SteamHistoryError) {
      // A revoked code never works again: stop showing the history as on.
      if (err.code === "invalid_auth") await forgetSteamHistory(prisma, session.user.id);
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }
    throw err;
  }
}
