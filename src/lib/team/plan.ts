/**
 * Match plan against a rival (TeamRival.plan): a few short lines per map and
 * side, written by any member. Two people edit it at once before a match, so
 * the screen sends one operation on one line and the server applies it to the
 * stored plan under the team lock; nobody ever writes the whole plan back.
 *
 * Pure module, covered by `npm run test:team`.
 */
import { z } from "zod";

export const PLAN_TEXT_MAX = 120;
/** Lines per map and side: a plan longer than this is not read in a warm-up. */
export const PLAN_LINES_MAX = 12;
/** Lines of the whole plan, over every map. */
export const PLAN_TOTAL_MAX = 200;

/** `map` of a line that holds on every map: it shows in the plan of each. */
export const PLAN_ANY = "any";

/** One line, line breaks and double spaces folded. */
const text = z
  .string()
  .max(PLAN_TEXT_MAX * 4)
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1).max(PLAN_TEXT_MAX));
const id = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);

const planLineSchema = z.object({
  id,
  map: z.string().regex(/^[a-z0-9_]{2,32}$/),
  /** The side we play it on, not the rival's. */
  side: z.enum(["CT", "T"]),
  text,
});
export type PlanLine = z.infer<typeof planLineSchema>;

export const planOpSchema = z.discriminatedUnion("op", [
  planLineSchema.omit({ id: true }).extend({ op: z.literal("add") }),
  z.object({ op: z.literal("edit"), id, text }),
  z.object({ op: z.literal("remove"), id }),
]);
export type PlanOp = z.infer<typeof planOpSchema>;

/** The stored plan; a line that can't be read is dropped, not the plan with it. */
export function parsePlan(raw: unknown): PlanLine[] {
  const lines = (raw as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) return [];
  return lines.flatMap((l) => {
    const line = planLineSchema.safeParse(l);
    return line.success ? [line.data] : [];
  });
}

export const planLines = (lines: PlanLine[], map: string, side: PlanLine["side"]) => lines.filter((l) => l.map === map && l.side === side);

/** The plan of a map as the screen shows it: what holds everywhere, then the map's own lines. */
export const planOf = (lines: PlanLine[], map: string, side: PlanLine["side"]) => [...(map === PLAN_ANY ? [] : planLines(lines, PLAN_ANY, side)), ...planLines(lines, map, side)];

/** The same line is already there (same side of the same map, whatever the case). */
export const planHas = (lines: PlanLine[], line: Omit<PlanLine, "id">) =>
  planLines(lines, line.map, line.side).some((l) => l.text.toLowerCase() === line.text.toLowerCase());

export type PlanResult = { ok: true; lines: PlanLine[] } | { ok: false; error: "limit" | "gone" };

/** `op` applied to the current lines; adding a line twice or removing a removed one changes nothing. */
export function applyPlanOp(lines: PlanLine[], op: PlanOp, newId: string): PlanResult {
  if (op.op === "add") {
    const line = { id: newId, map: op.map, side: op.side, text: op.text };
    if (planHas(lines, line)) return { ok: true, lines };
    if (lines.length >= PLAN_TOTAL_MAX || planLines(lines, op.map, op.side).length >= PLAN_LINES_MAX) return { ok: false, error: "limit" };
    return { ok: true, lines: [...lines, line] };
  }
  if (op.op === "remove") return { ok: true, lines: lines.filter((l) => l.id !== op.id) };
  if (!lines.some((l) => l.id === op.id)) return { ok: false, error: "gone" };
  return { ok: true, lines: lines.map((l) => (l.id === op.id ? { ...l, text: op.text } : l)) };
}

/** The plan as a message for the team's chat; a half without lines is left out. */
export function planText({ title, sides, lines, map, url }: { title: string; sides: Record<PlanLine["side"], string>; lines: PlanLine[]; map: string; url: string }): string {
  const halves = (["CT", "T"] as const).flatMap((side) => {
    const own = planOf(lines, map, side);
    return own.length > 0 ? [`**${sides[side]}**`, ...own.map((l) => `- ${l.text}`)] : [];
  });
  // <…> keeps Discord from adding a preview of a page only the team can open.
  return [`**${title}**`, ...halves, `<${url}>`].join("\n");
}
