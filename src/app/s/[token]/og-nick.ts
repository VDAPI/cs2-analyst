/**
 * Nicks on a link's picture. next/og asks Google Fonts for every character
 * the Geist font lacks, so those never reach it; and a nick with a hole in it
 * is somebody else's name, so it is whole or not there. Pure, covered by
 * `npm run test:social`.
 */

/** What Geist has: Latin, Cyrillic, a few Greek letters and signs. */
const DRAWN = /^[\x20-\x7e\u00a1-\u00ac\u00ae-\u0113\u0116-\u012b\u0139-\u0148\u014a-\u014d\u0150-\u017e\u0400-\u045f\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u20ac\u2122\u039b\u03a9\u03bb\u03bc\u03c0\u03c9]$/;
/** A sign next to the nick, not a letter of it ("Dog ★"). */
const ORNAMENT = /^[\p{S}\p{P}\p{M}\p{C}]+$/u;

/** The nick as it can be drawn, or null: then the player's number says who it is. */
export function drawnNick(name: string): string | null {
  const words = name
    .normalize("NFKC")
    .split(/\s+/)
    .filter((w) => w && ([...w].every((c) => DRAWN.test(c)) || !ORNAMENT.test(w)));
  return words.length && words.every((w) => [...w].every((c) => DRAWN.test(c))) ? words.join(" ") : null;
}

/** Any other text, without what can't be drawn. */
export function drawnText(text: string): string {
  return [...text.normalize("NFKC").replace(/\s+/g, " ")].filter((c) => DRAWN.test(c)).join("").replace(/ {2,}/g, " ").trim();
}

const EM: Array<[RegExp, number]> = [
  [/[ .,'!:;|()ilIj]/, 0.32],
  [/[rtf1*[\]-]/, 0.44],
  [/[WЖШЩЮ@]/, 1.05],
  [/[mwMOQGOОДжшщюфмыФЫМ%]/, 0.9],
  [/[A-ZА-ЯΩΛ&]/, 0.74],
];

/** About how wide a bold line is, px. */
export function nickWidth(text: string, size: number): number {
  return [...text].reduce((w, c) => w + (EM.find(([re]) => re.test(c))?.[1] ?? 0.65), 0) * size;
}

/** The nick cut to `max` px, with "…". */
export function fitNick(text: string, size: number, max: number): string {
  if (nickWidth(text, size) <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && nickWidth(`${chars.join("")}…`, size) > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
