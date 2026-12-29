/**
 * Who may read a match's replay data (ticks, kills, grenades, bombs, notes):
 * the uploader, or anyone holding a live share link of that match (S16). A
 * moment or a clip link opens only the seconds it plays (`window.ts`), so a
 * route that answers to one has to respect `round` and `windows`. Route
 * handlers take the token from `?share=`; who may open the match anyway
 * isn't limited by it. Pro demos (the pro pool, S13) are readable by every signed-in
 * player: "co zrobiłby pro" shows their rounds as 2D clips (S14). Teammates
 * read a member's team and rival matches read-only (S17, `teamCanSeeMatch`).
 * The public example analysis (/demo, S21) is readable by everyone, signed in
 * or not.
 *
 * Who may *make* a link is `canShareMatch`: the uploader anything, a teammate
 * a moment or a clip of a team match. A link asks the same rule about its
 * author on every read, so leaving the team turns their links off.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getAdminUser } from "@/lib/admin/session";
import type { Prisma } from "@prisma/client";
import { isDemoMatch } from "@/lib/demo/demo-match";
import { teamCanSeeMatch } from "@/lib/team/load";
import { getReplayViewer } from "@/lib/replay/viewer-context";
import { isShareToken, type ShareKind, type TickWindow } from "./share";
import { shareWindows } from "./window";

export interface MatchAccess {
  /** Signed-in uploader; null when reading through a share link. */
  ownerId: string | null;
  /** The only round a moment or clip link may read; null = every round. */
  round: number | null;
  /** The only ticks of it, a list because a clip can have cuts; nothing = the whole round. */
  windows?: TickWindow[] | null;
  /** The share link used, when not the owner. */
  shareId: string | null;
  /** Whose notes this access shows: the uploader's, or the author's of a share link. */
  uploaderId: string;
  /** Read through the public example analysis (/demo): the owner's notes stay private. */
  demo?: boolean;
}

/** May this user hand out a public link of this kind to the match? */
export async function canShareMatch(userId: string, matchId: string, kind: ShareKind): Promise<boolean> {
  const viewer = await getReplayViewer(prisma, userId, matchId);
  return !!viewer && (viewer.isUploader || (kind !== "report" && viewer.team != null));
}

/** Is a link that wasn't turned off still good? Only a teammate's link needs a lookup. */
export async function shareStands(share: { userId: string; matchId: string; kind: string }, uploaderId: string): Promise<boolean> {
  return share.userId === uploaderId || canShareMatch(share.userId, share.matchId, share.kind === "report" ? "report" : "clip");
}

export async function getMatchAccess(req: Request, matchId: string): Promise<MatchAccess | null> {
  const upload = await prisma.demoUpload.findFirst({
    where: { matchId, deletedAt: null },
    select: { userId: true, pro: true },
  });
  if (!upload) return null;

  const session = await getServerSession(authOptions);
  if (session?.user?.id && session.user.id === upload.userId) {
    return { ownerId: upload.userId, round: null, shareId: null, uploaderId: upload.userId };
  }
  if (upload.pro && session?.user?.id) {
    return { ownerId: null, round: null, shareId: null, uploaderId: upload.userId };
  }
  if (session?.user?.id && (await teamCanSeeMatch(prisma, session.user.id, matchId))) {
    return { ownerId: null, round: null, shareId: null, uploaderId: upload.userId };
  }

  const token = new URL(req.url).searchParams.get("share");
  if (!isShareToken(token)) {
    if (await isDemoMatch(prisma, matchId)) {
      return { ownerId: null, round: null, shareId: null, uploaderId: upload.userId, demo: true };
    }
    return null;
  }
  const share = await prisma.share.findUnique({ where: { token } });
  if (!share || share.revokedAt || share.matchId !== matchId) return null;
  if (!(await shareStands(share, upload.userId))) return null;
  const link = { ownerId: null, shareId: share.id, uploaderId: share.userId };
  if (share.kind === "report") return { ...link, round: null };
  const windows = shareWindows(share);
  return windows && share.roundNumber != null ? { ...link, round: share.roundNumber, windows } : null;
}

/**
 * Filter for a dashboard page of one match (/matches, /replay, /heatmaps):
 * only the signed-in uploader's live analysis; null when nobody is signed
 * in. Share links never open these pages: they have their own public view
 * (/s/[token]) and read replay data through `getMatchAccess`. With
 * `allowAdmin`, an admin may open any match (the admin analyses list links
 * to the match page). With `allowTeam`, a teammate may open a team or rival
 * match of a team both are in (read-only 2D replay, S17).
 */
export async function ownMatchWhere(
  matchId: string,
  opts: { allowAdmin?: boolean; allowTeam?: boolean } = {}
): Promise<Prisma.MatchWhereInput | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  if (opts.allowAdmin && (await getAdminUser())) return { id: matchId };
  if (opts.allowTeam && (await teamCanSeeMatch(prisma, session.user.id, matchId))) return { id: matchId };
  return { id: matchId, upload: { userId: session.user.id, deletedAt: null } };
}

/** A round the access may read. */
export function roundAllowed(access: MatchAccess, round: number): boolean {
  return access.round == null || access.round === round;
}
