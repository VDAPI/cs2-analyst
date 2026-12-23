/**
 * Pictures and text for the profile's link image. next/og draws only PNG and
 * JPEG, so WebP files and avatars go through sharp (it comes with Next); if
 * sharp or a picture is missing, the image is drawn without it.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const AVATAR_PX = 336;
const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
const AVATAR_TIMEOUT_MS = 1500;
/** Avatars are only fetched from where Steam and FACEIT keep them, never from an arbitrary address. */
const AVATAR_HOSTS = [/(^|\.)steamstatic\.com$/, /^steamcdn-a\.akamaihd\.net$/, /(^|\.)faceit-cdn\.net$/];

const dataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

async function toPng(input: Buffer | string, px: number, brightness = 1): Promise<string | null> {
  try {
    const { default: sharp } = await import("sharp");
    return dataUri(await sharp(input, { limitInputPixels: 40_000_000 }).resize(px, px, { fit: brightness === 1 ? "cover" : "contain", background: "#0000" }).modulate({ brightness }).png().toBuffer());
  } catch {
    return null;
  }
}

/** Converted map pictures and fonts, kept for the life of the process: files of the app, so there are few and they never change. */
const files = new Map<string, unknown>();

/** Loads once; a failure (null) is not kept, so odd map names can't fill the memory. */
async function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (files.has(key)) return files.get(key) as T;
  const value = await load();
  if (value != null) files.set(key, value);
  return value;
}

const MAP_FILE = /^\/maps\/(thumbs\/)?[a-z0-9_]+\.(webp|png)$/;

/** A map thumbnail from public/ by its URL path (maps.ts), brighter: the link is seen small on a phone. */
export function publicPng(path: string, px: number): Promise<string | null> {
  if (!MAP_FILE.test(path)) return Promise.resolve(null);
  return once(`${path}@${px}`, () => toPng(join(process.cwd(), "public", path), px, 1.6));
}

/**
 * The picture's whole background in one flat JPEG: a glow in the corner and,
 * with a map, its radar fading in from the left. next/og needs 0.6 s for one
 * big radial gradient; sharp draws all of it once per map.
 */
export function backdrop(radar: string | null, c: { base: string; glow: string }): Promise<string | null> {
  if (radar && !MAP_FILE.test(radar)) radar = null;
  return once(`backdrop ${radar}`, async () => {
    try {
      const { default: sharp } = await import("sharp");
      const svg = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${body}</svg>`);
      const shade = svg(`
        <defs>
          <linearGradient id="fade"><stop offset="0.35" stop-color="${c.base}"/><stop offset="1" stop-color="${c.base}" stop-opacity="0.35"/></linearGradient>
          <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="720"><stop stop-color="${c.glow}" stop-opacity="0.35"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="1200" height="630" fill="url(#fade)"/>
        <rect width="1200" height="630" fill="url(#glow)"/>`);
      // Radar 760 px, 90 px past the right edge and 120 px above the top.
      const map = radar && (await sharp(join(process.cwd(), "public", radar)).resize(760, 760).extract({ left: 0, top: 120, width: 670, height: 630 }).toBuffer());
      const layers = [...(map ? [{ input: map, left: 530, top: 0 }] : []), { input: shade }];
      const jpeg = await sharp({ create: { width: 1200, height: 630, channels: 3, background: c.base } })
        .composite(layers)
        .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
        .toBuffer();
      return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
    } catch {
      return null;
    }
  });
}

/** A font file of the `geist` package. */
export const geistFont = (file: string): Promise<Buffer> => once(file, () => readFile(join(process.cwd(), "node_modules/geist/dist/fonts", file)));

/** The last finished images, by everything drawn on them: a link posted on Discord is fetched many times. */
const drawn = new Map<string, ArrayBuffer>();
const DRAWN_MAX = 40;

export function cachedImage(key: string): ArrayBuffer | undefined {
  const hit = drawn.get(key);
  if (hit) {
    drawn.delete(key);
    drawn.set(key, hit);
  }
  return hit;
}

export function keepImage(key: string, image: ArrayBuffer): void {
  drawn.set(key, image);
  if (drawn.size > DRAWN_MAX) drawn.delete(drawn.keys().next().value!);
}

async function avatarBytes(image: string): Promise<Buffer | null> {
  const data = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(image);
  if (data) return Buffer.from(data[1], "base64");
  const url = URL.canParse(image) ? new URL(image) : null;
  if (!url || url.protocol !== "https:" || !AVATAR_HOSTS.some((re) => re.test(url.hostname))) return null;
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS) });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > AVATAR_MAX_BYTES) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length <= AVATAR_MAX_BYTES ? bytes : null;
}

/** The player's avatar, or null (then the initials are drawn). */
export async function avatarPng(image: string | null): Promise<string | null> {
  if (!image) return null;
  const bytes = await avatarBytes(image).catch(() => null);
  return bytes ? toPng(bytes, AVATAR_PX) : null;
}

/**
 * Only characters the bundled Geist font has. For anything else next/og asks
 * Google Fonts or an emoji CDN, which would send them the player's name.
 */
export function ogText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[^\x20-\x7e\u00a1-\u00ac\u00ae-\u0113\u0116-\u012b\u0139-\u0148\u014a-\u014d\u0150-\u017e\u0400-\u045f\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u20ac\u2122]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
