import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { demoParseQueue } from "@/lib/queue";
import {
  checkMonthlyDemoLimit,
  keepDemoSlotsLeft,
  limitReachedMessage,
  withUploadSlots,
} from "@/lib/limits";
import { storeUploadedDemo } from "@/lib/uploads/store-upload";
import { checkBodySize, receiveDemo, UploadError, type ReceivedDemo } from "@/lib/uploads/receive-demo";
import { faceitIdFromFileName, playedAtHint } from "@/lib/parsers/match-date";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { activeUploadId, FACEIT_UPLOAD_INCLUDE, releaseFaceitMatch } from "@/lib/faceit/analyze";
import { getQueueItems } from "@/lib/library";
import { activeSteamUploadId, releaseSteamMatch, STEAM_UPLOAD_INCLUDE } from "@/lib/steam/premier";
import { getTeamContext } from "@/lib/team/load";
import { canManageRivals } from "@/lib/team/roster";

/** 409 body for a demo the player already analyzed; the upload page maps `code` to its message. */
const DUPLICATE = { error: "This demo has already been analyzed", code: "duplicate" } as const;

function sanitizeFileName(name: string): string {
  // Keep alphanumerics, dots, hyphens, underscores. Replace everything else with _.
  // Defense in depth — the on-disk filename is a cuid, but the DB metadata
  // is sanitized so it can't break URLs or display layers downstream.
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 255);
}

/**
 * POST /api/uploads — multipart: file (.dem, or packed as .dem.zst / .bz2 /
 * .gz; at most 700 MB unpacked), optional keepDemo ("true"),
 * optional faceitMatch (FaceitMatch.id) to attach the demo to a match from
 * the player's FACEIT history, optional steamMatch (SteamMatch.id) to attach
 * it to a Premier match the player added, optional fileDate (the file's
 * modification time in ms, a hint for the match date).
 */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const limited = await rateLimit("upload", userId);
  if (limited) return limited;

  let demo: ReceivedDemo;
  try {
    checkBodySize(req);
    // Cheap check first: a player over the monthly limit never uploads the body.
    const earlyLimit = await checkMonthlyDemoLimit(userId);
    if (!earlyLimit.allowed) {
      return NextResponse.json({ error: limitReachedMessage(earlyLimit) }, { status: 403 });
    }
    demo = await receiveDemo(req);
  } catch (err) {
    if (err instanceof UploadError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
  try {
    return await acceptDemo(demo, userId);
  } finally {
    // Stored demos have been moved away; whatever is left was refused.
    await demo.discard();
  }
}

async function acceptDemo(demo: ReceivedDemo, userId: string): Promise<NextResponse> {
  const wantKeepDemo = demo.field("keepDemo") === "true";
  const faceitMatchRef = demo.field("faceitMatch");
  const steamMatchRef = demo.field("steamMatch");
  // Team analysis demo (scouting): someone else's match, filed in a folder.
  const kind = demo.field("kind") === "TEAM" ? "TEAM" : "PLAYER";
  const folderRef = demo.field("folder");
  let folderId: string | null = null;
  if (kind === "TEAM" && folderRef) {
    const folder = await prisma.teamFolder.findFirst({ where: { id: folderRef, userId }, select: { id: true } });
    if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    folderId = folder.id;
  }
  // A demo dropped into a rival's prep. The rival may have been merged into
  // another one while the file was on its way: then the demo is kept unlinked
  // and the client links it to the rival it became.
  const rivalRef = demo.field("rivalId");
  let rivalId: string | null = null;
  if (kind === "TEAM" && typeof rivalRef === "string" && rivalRef) {
    const rival = await prisma.teamRival.findUnique({ where: { id: rivalRef }, select: { id: true, teamId: true } });
    const team = rival && (await getTeamContext(prisma, userId, rival.teamId));
    if (rival && !(team && canManageRivals(team.role))) {
      return NextResponse.json({ error: "Rival not found" }, { status: 404 });
    }
    rivalId = rival?.id ?? null;
  }

  const safeName = sanitizeFileName(demo.fileName);

  // The same demo uploaded again (or a FACEIT demo downloaded by hand after
  // "Analyze selected" already fetched it) would be a second analysis of one
  // match: refuse it while the first one is in flight or kept.
  const fileFaceitId = faceitIdFromFileName(demo.fileName);
  const duplicate = await prisma.demoUpload.findFirst({
    where: {
      userId,
      deletedAt: null,
      status: { not: "FAILED" },
      OR: [
        { fileName: safeName, fileSize: demo.size },
        ...(fileFaceitId
          ? [{ faceitMatchId: fileFaceitId }, { fileName: { startsWith: fileFaceitId } }]
          : []),
      ],
    },
    select: { id: true },
  });
  if (duplicate) {
    // Dropped into a rival's prep: the demo the user has joins that rival. The
    // browser can't tell by itself for a packed file (it doesn't know the real size).
    if (rivalId) await prisma.demoUpload.update({ where: { id: duplicate.id }, data: { rivalId } });
    return NextResponse.json({ ...DUPLICATE, linked: rivalId != null }, { status: 409 });
  }

  // Optional link to a FACEIT history entry (upload fallback for "Analyze
  // selected" when automatic downloads aren't available). A FACEIT demo
  // dropped in by hand links to its history entry by file name, so the
  // FACEIT list marks the match as analyzed.
  let faceitRef = faceitMatchRef || null;
  if (kind === "PLAYER" && !faceitRef && !steamMatchRef && fileFaceitId) {
    const fm = await prisma.faceitMatch.findUnique({
      where: { userId_faceitMatchId: { userId, faceitMatchId: fileFaceitId } },
      select: { id: true },
    });
    faceitRef = fm?.id ?? null;
  }
  let faceitMatchId: string | null = null;
  if (faceitRef) {
    const fm = await prisma.faceitMatch.findUnique({
      where: { id: faceitRef },
      include: FACEIT_UPLOAD_INCLUDE,
    });
    if (!fm || fm.userId !== userId) {
      return NextResponse.json({ error: "FACEIT match not found" }, { status: 404 });
    }
    if (activeUploadId(fm)) {
      return NextResponse.json(DUPLICATE, { status: 409 });
    }
    faceitMatchId = fm.faceitMatchId;
  }

  // Optional link to a Premier match from /premier.
  let steamMatchId: string | null = null;
  if (!faceitMatchId && steamMatchRef) {
    const sm = await prisma.steamMatch.findUnique({
      where: { id: steamMatchRef },
      include: STEAM_UPLOAD_INCLUDE,
    });
    if (!sm || sm.userId !== userId) {
      return NextResponse.json({ error: "Premier match not found" }, { status: 404 });
    }
    if (activeSteamUploadId(sm)) {
      return NextResponse.json({ error: "This Premier match already has a demo" }, { status: 409 });
    }
    steamMatchId = sm.id;
  }

  console.log(`[upload] received file="${safeName}" size=${demo.size}`);

  // Enforce the monthly demo limit and the "keep demo" cap (shared with
  // FACEIT/Premier downloads), then create the upload record (sanitized name
  // as DB metadata) and claim the FACEIT/Premier match — one step per user,
  // so parallel uploads can't all take the same last slot or the same match.
  const reserved = await withUploadSlots(userId, async (tx, usage) => {
    if (!usage.allowed) return { error: limitReachedMessage(usage), status: 403 } as const;

    if (faceitMatchId) {
      const fm = await tx.faceitMatch.findUnique({
        where: { userId_faceitMatchId: { userId, faceitMatchId } },
        include: FACEIT_UPLOAD_INCLUDE,
      });
      if (!fm || activeUploadId(fm)) {
        return { ...DUPLICATE, status: 409 } as const;
      }
      if (fm.upload) await releaseFaceitMatch(userId, fm.faceitMatchId, tx);
    }
    if (steamMatchId) {
      const sm = await tx.steamMatch.findUnique({
        where: { id: steamMatchId },
        include: STEAM_UPLOAD_INCLUDE,
      });
      if (!sm || activeSteamUploadId(sm)) {
        return { error: "This Premier match already has a demo", status: 409 } as const;
      }
      if (sm.upload) await releaseSteamMatch(sm.id, tx);
    }

    // Over the plan's "keep demo" cap the analysis still runs, without keeping the .dem.
    const keepDemo = wantKeepDemo && keepDemoSlotsLeft(usage) > 0;
    const created = await tx.demoUpload.create({
      data: {
        userId,
        fileName: safeName,
        fileSize: demo.size,
        fileUrl: "",
        status: "QUEUED",
        keepDemo,
        kind,
        folderId,
        rivalId,
        playedAt: playedAtHint(demo.field("fileDate")),
        ...(faceitMatchId ? { source: "FACEIT" as const, faceitMatchId } : {}),
        ...(steamMatchId ? { source: "STEAM" as const } : {}),
      },
    });
    if (steamMatchId) {
      await tx.steamMatch.update({
        where: { id: steamMatchId },
        data: { uploadId: created.id },
      });
    }
    if (faceitMatchId) {
      await tx.faceitMatch.update({
        where: { userId_faceitMatchId: { userId, faceitMatchId } },
        data: { uploadId: created.id },
      });
    }
    return { upload: created, keepDemo } as const;
  });
  if ("error" in reserved) {
    const { status, ...body } = reserved;
    return NextResponse.json(body, { status });
  }
  const { upload, keepDemo } = reserved;

  // Hand the file to the demo store under a cuid-derived name (moves it to R2 if set up).
  let fileUrl: string;
  try {
    fileUrl = await storeUploadedDemo(upload.id, demo.path);
  } catch (err) {
    console.error(`[upload] storing demo failed: uploadId=${upload.id}`, err);
    await prisma.demoUpload.update({
      where: { id: upload.id },
      data: {
        status: "FAILED",
        // Details (paths, R2 errors) stay in the server log above.
        error: "Storing the demo failed",
      },
    });
    return NextResponse.json({ error: "Failed to store the demo" }, { status: 500 });
  }

  // Enqueue parse job
  await demoParseQueue.add("parse", {
    uploadId: upload.id,
    filePath: fileUrl,
    userId,
  });

  console.log(`[upload] queued parse job uploadId=${upload.id} fileUrl="${fileUrl}"`);

  return NextResponse.json(
    // keepDemoIgnored: "keep demo" was asked for but the plan's cap is reached.
    { uploadId: upload.id, keepDemo, keepDemoIgnored: wantKeepDemo && !keepDemo },
    { status: 201 }
  );
}

/** GET /api/uploads — uploads that aren't finished matches yet (the top of /matches). */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ items: await getQueueItems(prisma, session.user.id) });
}
