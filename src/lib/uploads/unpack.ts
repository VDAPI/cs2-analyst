/** Streaming decompression of packed demos, off the main thread where the platform allows it. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { Duplex, Transform } from "node:stream";
import * as zlib from "node:zlib";
import { Decompress } from "fzstd";
import unbzip2Stream from "unbzip2-stream";
import type { DemoPacking } from "./packing";

/** A stream that takes the packed bytes and gives the .dem; null for a plain one. */
export async function unpackStream(packing: DemoPacking): Promise<Duplex | null> {
  switch (packing) {
    case "none":
      return null;
    case "gz":
      return zlib.createGunzip();
    case "zst":
      return zstdStream();
    case "bz2":
      return (await bzip2Process()) ?? unbzip2Stream();
  }
}

function zstdStream(): Duplex {
  // In Node since 22.15; older versions use the (slower) JS decoder.
  if (typeof zlib.createZstdDecompress === "function") return zlib.createZstdDecompress();
  const decoder = new Decompress();
  const out = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      try {
        decoder.push(new Uint8Array(chunk));
        cb();
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    },
    flush(cb) {
      try {
        decoder.push(new Uint8Array(0), true);
        cb();
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    },
  });
  // fzstd may reuse its buffer across callbacks: copy.
  decoder.ondata = (chunk) => out.push(Buffer.from(chunk));
  return out;
}

/**
 * The system's bzip2, when there is one: unpacking a 300 MB .bz2 in JS would
 * keep the server busy for about a minute. Null on machines without it.
 */
async function bzip2Process(): Promise<Duplex | null> {
  const child = spawn("bzip2", ["-dc"], { stdio: ["pipe", "pipe", "ignore"] });
  try {
    await once(child, "spawn");
  } catch {
    return null;
  }
  // stdout ends the same way for a damaged file as for a whole one: only the
  // exit code tells them apart.
  const exited = once(child, "close").then(([code]) => {
    if (code !== 0) throw new Error("Damaged .bz2 file");
  });
  exited.catch(() => {});
  child.stdin.on("error", () => {});
  return Duplex.from({
    writable: child.stdin,
    readable: (async function* () {
      try {
        yield* child.stdout;
        await exited;
      } finally {
        child.kill();
      }
    })(),
  });
}
