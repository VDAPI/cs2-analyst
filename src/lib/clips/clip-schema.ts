/** Validation of shared clips, apart from `clip.ts` so that the browser doesn't download zod. */
import { z } from "zod";
import { noteShapeSchema } from "@/lib/replay/note-schema";
import { MAX_NOTE_TEXT, MAX_SHAPES } from "@/lib/replay/notes";
import { CLIP_KINDS, MAX_CLIP_SECONDS, clipDuration, drawingsFit } from "./clip";

const tick = z.number().int().min(0).max(10_000_000);
const side5 = z.number().int().min(1).max(5);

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
      .array(z.object({ tick, shapes: z.array(noteShapeSchema).min(1).max(MAX_SHAPES), text: z.string().max(MAX_NOTE_TEXT).optional() }))
      .refine(drawingsFit, "Drawings too large")
      .optional(),
    /** The server made sure `drawings` are the author's when the link was made; never taken from a request. */
    checked: z.literal(true).optional(),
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
