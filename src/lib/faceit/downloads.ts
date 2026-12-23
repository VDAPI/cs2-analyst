/**
 * FACEIT Downloads API — server-side only.
 *
 * Exchanges a demo resource URL (demo_url[0] from the Data API) for a
 * short-lived presigned S3 URL, then streams + decompresses the zstd demo
 * to disk with bounded memory.
 *
 * Never expose FACEIT_DOWNLOADS_API_KEY to the client. Signed URLs are
 * short-lived — exchange immediately before download, never persist them.
 */
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { unpackStream } from "@/lib/uploads/unpack";

const FACEIT_DOWNLOAD_API =
  "https://open.faceit.com/download/v2/demos/download";

/**
 * Thrown when a demo is not yet available (missing/empty resource URL, or a
 * 404 from the download gateway). Retryable — the demo may appear later.
 */
export class DemoNotReadyError extends Error {
  readonly retryable = true;
  constructor(message: string) {
    super(message);
    this.name = "DemoNotReadyError";
  }
}

function getDownloadsApiKey(): string {
  const key = process.env.FACEIT_DOWNLOADS_API_KEY;
  if (!key) throw new Error("FACEIT_DOWNLOADS_API_KEY is not set");
  return key;
}

/**
 * Exchange a demo resource URL for a short-lived presigned S3 download URL.
 * Throws DemoNotReadyError on a 404 or empty resource (treat as "not ready").
 */
export async function getSignedDemoUrl(resourceUrl: string): Promise<string> {
  if (!resourceUrl || resourceUrl.trim().length === 0) {
    throw new DemoNotReadyError("Empty demo resource URL");
  }

  const res = await fetch(FACEIT_DOWNLOAD_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getDownloadsApiKey()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ resource_url: resourceUrl }),
  });

  if (res.status === 404) {
    throw new DemoNotReadyError(`Demo not found (404) for ${resourceUrl}`);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `FACEIT download API error: ${res.status} ${res.statusText} ${body}`
    );
  }

  const data = (await res.json()) as {
    payload?: { download_url?: string };
  };
  const signed = data.payload?.download_url;
  if (!signed) {
    throw new DemoNotReadyError("Download API returned no download_url");
  }
  return signed;
}

/**
 * Stream a presigned URL's zstd demo to `destPath`, unpacked on the way.
 * The caller cleans up `destPath` in its own finally block.
 */
export async function downloadAndDecompressDemo(signedUrl: string, destPath: string): Promise<void> {
  // Plain GET, no extra headers: the URL is presigned.
  const res = await fetch(signedUrl);
  if (res.status === 404) {
    throw new DemoNotReadyError(`Signed URL 404 — demo not ready`);
  }
  if (!res.ok || !res.body) {
    throw new Error(`Demo download failed: ${res.status} ${res.statusText}`);
  }
  await pipeline([
    Readable.fromWeb(res.body as NodeReadableStream<Uint8Array>),
    (await unpackStream("zst"))!,
    createWriteStream(destPath),
  ]);
}
