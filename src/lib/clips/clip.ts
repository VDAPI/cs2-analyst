/**
 * 2D clips (S25). A clip is one round played as a list of `segments` (tick
 * ranges in order, the dull parts between them cut out). Everything that
 * plays, records or shares a clip works on that list:
 *
 * - `clipDuration(segments)`: length of the film in seconds,
 * - `tickAtTime(segments, s)` / `timeAtTick(segments, tick)`: film ↔ game,
 * - `exportTicks(segments, fps)`: the tick of every frame of a file,
 * - `ClipShare`: the clip as stored behind a public link (`Share.clip`).
 *
 * A plain cut is a list of one: `[{ from, to }]`. Pure and browser-safe,
 * covered by `npm run test:social`.
 */
import { z } from "zod";
import type { TFunction } from "@/lib/i18n/translate";
import { MAX_SHAPES, countPoints, noteShapeSchema, type NoteShape } from "@/lib/replay/notes";
import type { Highlight } from "./highlights";

/** Longest clip, seconds of film (export and shared links). */
export const MAX_CLIP_SECONDS = 30;
export const CLIP_TICK_RATE = 64;

/** One uncut stretch of the round, ticks, `to` included. */
export interface ClipSegment {
  from: number;
  to: number;
}

export type ClipFormat = "mp4" | "gif";

/** Output size (square, px) and frame rate per format. */
export const EXPORT_SETTINGS: Record<ClipFormat, { size: number; fps: number }> = {
  mp4: { size: 720, fps: 30 },
  gif: { size: 420, fps: 12 },
};

export interface GifSettings {
  size: number;
  fps: number;
  colors: number;
}
/** Discord without Nitro takes 10 MB; the rest is a margin. */
export const GIF_MAX_BYTES = 9_000_000;
/** From the best picture to the smallest file. */
const GIF_STEPS: GifSettings[] = [
  { ...EXPORT_SETTINGS.gif, colors: 256 },
  { size: 400, fps: 10, colors: 128 },
  { size: 360, fps: 8, colors: 64 },
  { size: 300, fps: 6, colors: 32 },
];
/** A clip up to this long (s) starts with that step. */
const GIF_STEP_UP_TO_S = [12, 20, Infinity];

/** Settings to try for a GIF of this length, in order: the next one when the file grows past GIF_MAX_BYTES. */
export function gifSettings(seconds: number): GifSettings[] {
  return GIF_STEPS.slice(GIF_STEP_UP_TO_S.findIndex((s) => seconds <= s));
}
/** The last frame is held this long at the end of an exported clip. */
export const EXPORT_HOLD_S = 0.8;

// ─── Film time ↔ game tick ─────────────────────────────────

/** Seconds of film: the segments' lengths added up. */
export function clipDuration(segments: ClipSegment[], tickRate = CLIP_TICK_RATE): number {
  return segments.reduce((sum, s) => sum + (s.to - s.from), 0) / tickRate;
}

/** Game tick shown `seconds` into the film, clamped to it. A cut belongs to the segment after it. */
export function tickAtTime(segments: ClipSegment[], seconds: number, tickRate = CLIP_TICK_RATE): number {
  let left = Math.max(0, seconds) * tickRate;
  for (const s of segments) {
    if (left < s.to - s.from) return s.from + left;
    left -= s.to - s.from;
  }
  return segments.length ? segments[segments.length - 1].to : 0;
}

/** Seconds into the film at a game tick; a tick that was cut out gives the cut. */
export function timeAtTick(segments: ClipSegment[], tick: number, tickRate = CLIP_TICK_RATE): number {
  return segments.reduce((sum, s) => sum + Math.max(0, Math.min(tick, s.to) - s.from), 0) / tickRate;
}

/**
 * Game tick of every frame of an exported clip: real time (1×) at `fps`, the
 * segments one after another, then the last frame held for EXPORT_HOLD_S.
 */
export function exportTicks(segments: ClipSegment[], fps: number, tickRate = CLIP_TICK_RATE): number[] {
  const frames = Math.ceil(clipDuration(segments, tickRate) * fps - 1e-6);
  const out = Array.from({ length: frames }, (_, i) => Math.round(tickAtTime(segments, i / fps, tickRate) * 100) / 100);
  const last = tickAtTime(segments, Infinity, tickRate);
  const hold = Math.round(EXPORT_HOLD_S * fps);
  for (let i = 0; i <= hold; i++) out.push(last);
  return out;
}

// ─── Shared clips ──────────────────────────────────────────

export const CLIP_KINDS = ["clutch", "retake", "ace", "4k", "3k", "2k", "finding", "replay"] as const;
export type ClipKind = (typeof CLIP_KINDS)[number];

const tick = z.number().int().min(0).max(10_000_000);
const side5 = z.number().int().min(1).max(5);

/** A drawing on the film: a note's or the unsaved sketch. */
export interface ClipDrawing {
  /** The moment it was drawn at; on the film for NOTE_WINDOW_S around it. */
  tick: number;
  shapes: NoteShape[];
}
export const MAX_CLIP_DRAWINGS = 10;
/** Points and shapes of all drawings of one clip: the link's body stays under 64 KB. */
export const MAX_CLIP_POINTS = 2000;
export const MAX_CLIP_SHAPES = 80;

export function drawingsFit(all: readonly ClipDrawing[]): boolean {
  return (
    all.length <= MAX_CLIP_DRAWINGS &&
    all.reduce((n, d) => n + d.shapes.length, 0) <= MAX_CLIP_SHAPES &&
    all.reduce((n, d) => n + countPoints(d.shapes), 0) <= MAX_CLIP_POINTS
  );
}

/**
 * `Share.clip` of a clip link: what to draw, validated on write and read.
 * `from`/`to` span the whole clip; links made before segments existed carry
 * only those, and read as one uncut segment.
 */
export const clipShareSchema = z
  .object({
    from: tick,
    to: tick,
    segments: z.array(z.object({ from: tick, to: tick })).min(1).max(12).optional(),
    focus: tick,
    kind: z.enum(CLIP_KINDS),
    clutch: side5.nullable().optional(),
    /** Alive at the plant, a retake. */
    retake: z.object({ ct: side5, t: side5 }).nullable().optional(),
    kills: z.number().int().min(0).max(10).optional(),
    findingType: z.string().max(64).optional(),
    severity: z.enum(["high", "medium", "low"]).optional(),
    target: z.string().max(32).nullable().optional(),
    /** Everyone the clip is about (a team play); the link's `steamId` leads. */
    players: z.array(z.string().max(32)).max(5).optional(),
    marks: z.array(tick).max(10).default([]),
    /** The mark that is a defuse, not a kill. */
    defuse: tick.nullable().optional(),
    /** false: the whole map ("replay" without a player). */
    follow: z.boolean().default(false),
    drawings: z
      .array(z.object({ tick, shapes: z.array(noteShapeSchema).min(1).max(MAX_SHAPES) }))
      .refine(drawingsFit, "Drawings too large")
      .optional(),
  })
  .transform((c) => ({ ...c, segments: c.segments ?? [{ from: c.from, to: c.to }] }))
  .refine(
    ({ segments: s, from, to }) =>
      s[0].from === from && s[s.length - 1].to === to && s.every((x, i) => x.to > x.from && (i === 0 || x.from >= s[i - 1].to)),
    "bad range"
  )
  .refine((c) => clipDuration(c.segments) <= MAX_CLIP_SECONDS, "too long")
  .refine((c) => c.focus >= c.from && c.focus <= c.to, "focus outside range");

export type ClipShare = z.output<typeof clipShareSchema>;

export function parseClipShare(json: unknown): ClipShare | null {
  const r = clipShareSchema.safeParse(json);
  return r.success ? r.data : null;
}

/** The same film: two links to it can be one link. */
export function sameClip(a: ClipShare, b: ClipShare): boolean {
  return (
    a.kind === b.kind &&
    a.segments.length === b.segments.length &&
    JSON.stringify(a.drawings ?? []) === JSON.stringify(b.drawings ?? []) &&
    a.segments.every((s, i) => s.from === b.segments[i].from && s.to === b.segments[i].to)
  );
}

/** ASCII-only file name, e.g. "cs2-analyst-mirage-r14-clutch-1v3.mp4". */
export function clipFileName(parts: { map: string; round: number; label: string }, ext: string): string {
  const slug = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/ł/g, "l")
      .replace(/Ł/g, "L")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/^de_/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const name = ["cs2-analyst", slug(parts.map), `r${parts.round}`, slug(parts.label)].filter(Boolean).join("-").slice(0, 80);
  return `${name}.${ext}`;
}

/** "Clutch 1v3 · 3K", "Retake 2v2", "Ace", "4K": the title of a highlight. */
export function highlightTitle(
  t: TFunction,
  h: { kind: ClipKind; clutch?: number | null; retake?: { ct: number; t: number } | null; kills?: number }
): string {
  if (h.kind === "retake") return `Retake${h.retake ? ` ${h.retake.ct}v${h.retake.t}` : ""}`;
  if (h.kind === "clutch") {
    const base = t("clips.kind.clutch", { n: h.clutch ?? 1 });
    const kills = h.kills ?? 0;
    return kills >= 3 ? `${base} · ${kills >= 5 ? t("clips.kind.ace") : `${kills}K`}` : base;
  }
  if (h.kind === "ace") return t("clips.kind.ace");
  if (h.kind === "replay") return t("replay2d.clips.title");
  if (h.kind === "4k" || h.kind === "3k" || h.kind === "2k") return h.kind.toUpperCase();
  return t("clips.kind.finding");
}

/** Title, second line and file label of a clip cut out of the replay: "2K" of its player, else "Runda 3, 1:02". */
export function replayClipText(
  t: TFunction,
  c: { round: number; clock: string; map: string; player: string | null; kills: number }
): { title: string; subtitle: string; file: string } {
  const multi = c.player && c.kills >= 2 ? (c.kills >= 5 ? t("clips.kind.ace") : `${c.kills}K`) : null;
  return {
    title: multi ?? t("replay2d.clips.moment", { round: c.round, clock: c.clock }),
    subtitle: [c.player, c.map, multi && `R${c.round}`].filter(Boolean).join(" · "),
    file: `${c.clock} ${multi ?? ""}`,
  };
}

/** The shared form of a finding's 2D clip (the same window as on the report). */
export function findingClipShare(
  f: { type: string; tick: number; severity: "high" | "medium" | "low"; targetSteamId: string | null },
  clip: { before: number; after: number }
): ClipShare {
  const half = (MAX_CLIP_SECONDS * CLIP_TICK_RATE) / 2;
  const before = Math.min(half, Math.round(clip.before * CLIP_TICK_RATE));
  const after = Math.max(1, Math.min(half, Math.round(clip.after * CLIP_TICK_RATE)));
  const from = Math.max(0, f.tick - before);
  const to = f.tick + after;
  return {
    from,
    to,
    segments: [{ from, to }],
    focus: f.tick,
    kind: "finding",
    findingType: f.type,
    severity: f.severity,
    target: f.targetSteamId,
    marks: [],
    follow: false,
  };
}

/** The shared form of a highlight's clip. */
export function highlightClipShare(h: Highlight): ClipShare {
  return {
    from: h.from,
    to: h.to,
    segments: h.segments,
    focus: h.focus,
    kind: h.kind,
    clutch: h.clutch,
    retake: h.retake,
    kills: h.kills,
    players: h.players,
    marks: h.marks.slice(-10),
    defuse: h.defuse,
    follow: true,
  };
}
