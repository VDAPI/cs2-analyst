import { prisma } from "@/lib/db/prisma";
import { demoParseQueue } from "@/lib/queue";
import { storeDemoFile } from "@/lib/storage/demo-store";
import { claimAnalysis, redisAliveStore, type RedisCommands } from "./queue-watch";

/**
 * Hand a received demo to the demo store and note where it is. Copying it to
 * R2 can take minutes: the claim tells the queue watch that the upload, which
 * has neither a file nor a job yet, isn't lost.
 */
export async function storeUploadedDemo(uploadId: string, path: string): Promise<string> {
  const redis = (await demoParseQueue.client) as unknown as RedisCommands;
  const release = await claimAnalysis(redisAliveStore(redis), uploadId);
  try {
    const fileUrl = await storeDemoFile(uploadId, path);
    await prisma.demoUpload.update({ where: { id: uploadId }, data: { fileUrl } });
    return fileUrl;
  } finally {
    await release?.();
  }
}
