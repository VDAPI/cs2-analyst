import { NextResponse } from "next/server";
import { loadClipSource } from "@/lib/progress/public-profile";
import { clientIp } from "@/lib/security/rate-limit";
import { rateLimit } from "@/lib/security/rate-limit-http";

/**
 * GET /u/<slug>/clip/<token> — what the 2D player needs to play a clip of this
 * profile: the match and the player's SteamID. The page never carries them;
 * the browser asks here when somebody presses play. Public, like the profile:
 * 404 once the profile, the consent for clips or the clip's link is off.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; token: string }> }) {
  const limited = await rateLimit("profileClip", clientIp(req.headers));
  if (limited) return limited;
  const { slug, token } = await params;
  const source = await loadClipSource(slug, token);
  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(source, { headers: { "cache-control": "private, no-store" } });
}
