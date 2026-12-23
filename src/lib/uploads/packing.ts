/**
 * Which demo files the app takes: a plain .dem, or packed the way FACEIT
 * (.zst) and Valve (.bz2) hand them out, or gzipped. Used by the browser
 * (file pickers) and the server.
 */
export type DemoPacking = "none" | "zst" | "bz2" | "gz";

const PACKED = /\.dem\.(zst|bz2|gz)$/i;

/** For `<input type="file" accept>`; browsers match the last extension only. */
export const DEMO_ACCEPT = ".dem,.zst,.bz2,.gz";

/** null when the name isn't a demo's. */
export function demoPacking(fileName: string): DemoPacking | null {
  const packed = PACKED.exec(fileName);
  if (packed) return packed[1].toLowerCase() as DemoPacking;
  return /\.dem$/i.test(fileName) ? "none" : null;
}

/** "match.dem.zst" → "match.dem" */
export function unpackedName(fileName: string): string {
  return fileName.replace(PACKED, ".dem");
}
