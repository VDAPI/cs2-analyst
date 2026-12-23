import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getAdminUser } from "@/lib/admin/session";
import { demoParseQueue } from "@/lib/queue";
import { storeDemoFile } from "@/lib/storage/demo-store";
import { receiveDemo, UploadError, type ReceivedDemo } from "@/lib/uploads/receive-demo";
import { playedAtHint } from "@/lib/parsers/match-date";
import { getProPoolUserId, labelFromFileName, sanitizeLabel } from "@/lib/norms/pro-pool";

/**
 * POST /api/admin/pro — multipart: file (.dem or packed), optional label. Adds a pro
 * demo to the pro pool: parsed like any upload, its players feed the pro norms.
 */
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let demo: ReceivedDemo;
  try {
    demo = await receiveDemo(req);
  } catch (err) {
    if (err instanceof UploadError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
  try {
    return await acceptProDemo(demo, admin.id);
  } finally {
    // Stored demos have been moved away; whatever is left was refused.
    await demo.discard();
  }
}

async function acceptProDemo(demo: ReceivedDemo, adminId: string): Promise<NextResponse> {
  const proLabel = sanitizeLabel(demo.field("label")) ?? labelFromFileName(demo.fileName);
  const fileName = demo.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 255);
  // The same demo twice would count its players twice in the pro norms.
  const duplicate = await prisma.demoUpload.findFirst({
    where: { pro: true, deletedAt: null, fileName, fileSize: demo.size, status: { not: "FAILED" } },
    select: { id: true },
  });
  if (duplicate) return NextResponse.json({ error: "This demo is already in the pro pool" }, { status: 409 });
  const userId = await getProPoolUserId(prisma);
  const upload = await prisma.demoUpload.create({
    data: {
      userId,
      fileName,
      fileSize: demo.size,
      fileUrl: "",
      status: "QUEUED",
      pro: true,
      proLabel,
      playedAt: playedAtHint(demo.field("fileDate")),
    },
  });

  let fileUrl: string;
  try {
    fileUrl = await storeDemoFile(upload.id, demo.path);
  } catch (err) {
    await prisma.demoUpload.update({
      where: { id: upload.id },
      data: { status: "FAILED", error: `Storing the demo failed: ${err instanceof Error ? err.message : String(err)}` },
    });
    return NextResponse.json({ error: "Failed to store the demo" }, { status: 500 });
  }
  await prisma.demoUpload.update({ where: { id: upload.id }, data: { fileUrl } });
  await demoParseQueue.add("parse", { uploadId: upload.id, filePath: fileUrl, userId });
  console.log(`[admin] pro demo uploadId=${upload.id} label="${proLabel}" by=${adminId}`);
  return NextResponse.json({ uploadId: upload.id, label: proLabel });
}
