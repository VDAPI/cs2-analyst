/**
 * Reads a multipart demo upload straight to disk, unpacking it on the way, so
 * a 700 MB demo never sits in memory. Form fields may come in any order.
 */
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import busboy from "busboy";
import { classifyDemoHeader, DEMO_HEADER_BYTES, demoHeaderError } from "@/lib/security/demo-file";
import { LOCAL_DEMO_DIR } from "@/lib/storage/demo-store";
import { demoPacking, unpackedName } from "./packing";
import { unpackStream } from "./unpack";

/** Per demo, counted after unpacking. */
export const MAX_DEMO_BYTES = 700 * 1024 * 1024;
/** The file plus multipart headers and the small form fields. */
const MAX_BODY_BYTES = MAX_DEMO_BYTES + 1024 * 1024;
const TOO_LARGE = "File too large (max 700MB)";
const PART_SUFFIX = ".part";

/** A refused upload: `message` goes to the client with `status`. */
export class UploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface ReceivedDemo {
  /** Where the unpacked demo is; move it (storeDemoFile) or `discard()` it. */
  path: string;
  /** The .dem's name, without the packing extension. */
  fileName: string;
  /** Unpacked size in bytes. */
  size: number;
  field(name: string): string | null;
  discard(): Promise<void>;
}

/** Refuse oversize (or unsized, chunked) bodies before reading a byte. */
export function checkBodySize(req: Request): void {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0) throw new UploadError("Missing Content-Length", 411);
  if (length > MAX_BODY_BYTES) throw new UploadError(TOO_LARGE, 413);
}

export async function receiveDemo(
  req: Request,
  { dir = LOCAL_DEMO_DIR, maxBytes = MAX_DEMO_BYTES }: { dir?: string; maxBytes?: number } = {}
): Promise<ReceivedDemo> {
  checkBodySize(req);
  if (!req.body) throw new UploadError("No file provided", 400);

  let form: busboy.Busboy;
  try {
    form = busboy({ headers: Object.fromEntries(req.headers), limits: { files: 1, fields: 20, fieldSize: 4096 } });
  } catch {
    throw new UploadError("Expected a multipart form", 400);
  }
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${randomUUID()}${PART_SUFFIX}`);
  const discard = () => unlink(path).catch(() => {});

  const fields = new Map<string, string>();
  let file: Promise<{ fileName: string; size: number } | UploadError> | null = null;
  form.on("field", (name, value) => fields.set(name, value));
  form.on("file", (_name, stream, info) => {
    file = saveDemo(stream, info.filename ?? "", path, maxBytes).catch(async (err) => {
      // Take in the rest of the body: a browser still sending doesn't read an early answer.
      try {
        if (!stream.destroyed) for await (const _ of stream) void _;
      } catch {
        // It went away meanwhile; the reason below still stands.
      }
      return err instanceof UploadError ? err : new UploadError("Failed to store the demo", 500);
    });
  });

  try {
    await pipeline(Readable.fromWeb(req.body as unknown as NodeReadableStream<Uint8Array>), form);
  } catch (err) {
    await (file as Promise<unknown> | null)?.catch(() => {});
    await discard();
    // The browser went away, or the form is malformed: nobody to tell more.
    console.warn("[upload] body ended early:", err instanceof Error ? err.message : err);
    throw new UploadError("The upload was interrupted", 400);
  }
  const saved = await (file as Promise<{ fileName: string; size: number } | UploadError> | null);
  if (!saved) throw new UploadError("No file provided", 400);
  if (saved instanceof UploadError) {
    await discard();
    throw saved;
  }
  return { path, ...saved, field: (name) => fields.get(name) ?? null, discard };
}

async function saveDemo(
  file: Readable,
  name: string,
  path: string,
  maxBytes: number
): Promise<{ fileName: string; size: number }> {
  const packing = demoPacking(name);
  if (packing === null) throw new UploadError("Only .dem files are accepted", 400);

  let size = 0;
  let head = Buffer.alloc(0);
  const check = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > maxBytes) return cb(new UploadError(TOO_LARGE, 413));
      if (head.length < DEMO_HEADER_BYTES) {
        head = Buffer.concat([head, chunk.subarray(0, DEMO_HEADER_BYTES - head.length)]);
        // The name says .dem; the first bytes must say so too (CS2 magic), so a
        // renamed archive or a CS:GO demo never reaches the parser.
        const error = head.length === DEMO_HEADER_BYTES ? demoHeaderError(classifyDemoHeader(head)) : null;
        if (error) return cb(new UploadError(error, 400));
      }
      cb(null, chunk);
    },
    flush(cb) {
      // Shorter than a header: judged by what there is.
      const error = head.length < DEMO_HEADER_BYTES ? demoHeaderError(classifyDemoHeader(head)) : null;
      cb(error ? new UploadError(error, 400) : null);
    },
  });

  const unpack = await unpackStream(packing);
  // Pump by hand instead of piping `file`: a failed pipeline would destroy it,
  // and the rest of the body could not be read.
  const sink = unpack ?? check;
  const steps = unpack ? [unpack, check] : [check];
  let failure: unknown = null;
  const written = pipeline([...steps, createWriteStream(path)]).catch((err) => {
    failure = err;
  });
  file.on("data", (chunk: Buffer) => {
    if (failure || sink.destroyed) return;
    if (!sink.write(chunk)) {
      file.pause();
      const resume = () => {
        sink.off("drain", resume);
        file.resume();
      };
      sink.on("drain", resume);
      void written.then(resume);
    }
  });
  try {
    await new Promise<void>((resolve, reject) => {
      file.on("end", resolve);
      file.on("error", reject);
    });
  } catch (err) {
    sink.destroy();
    await written;
    throw err;
  }
  if (!sink.destroyed) sink.end();
  await written;
  if (failure instanceof UploadError) throw failure;
  if (failure) {
    console.error("[upload] storing demo failed:", failure);
    throw packing === "none"
      ? new UploadError("Failed to store the demo", 500)
      : new UploadError("The packed file is damaged", 400);
  }
  return { fileName: unpackedName(name), size };
}

/** Delete uploads that stopped half-way (the server was killed). Returns how many. */
export async function sweepPartialUploads(olderThanMs = 24 * 60 * 60 * 1000, dir = LOCAL_DEMO_DIR): Promise<number> {
  let removed = 0;
  for (const name of await readdir(dir).catch(() => [])) {
    if (!name.endsWith(PART_SUFFIX)) continue;
    const path = join(dir, name);
    const info = await stat(path).catch(() => null);
    if (!info || Date.now() - info.mtimeMs < olderThanMs) continue;
    await unlink(path).catch(() => {});
    removed++;
  }
  return removed;
}
