/**
 * The one habit of a rival worth saying on the team's overview and in the list
 * of rivals: the strongest one of their prep sheets, over every map we have
 * demos of, so neither says anything the sheet doesn't.
 */
import type { PrismaClient } from "@prisma/client";
import type { AntiStratReport } from "./antistrat";
import { reportLanes } from "./breakdown-text";
import { buildHabits, type Habit } from "./habits";
import type { TeamContext } from "./load";
import { getRivalMapReport } from "./map-report";
import { wilsonLow } from "./wilson";

export interface RivalHeadline {
  /** The sheet it is on. */
  map: string;
  habit: Habit;
  names: AntiStratReport["names"];
  /** Maps it was looked for on. */
  sheets: number;
}

/** `sheets` in the order the rival's maps are listed. Null when nothing is certain yet. */
export function rivalHeadline(sheets: Array<{ map: string; report: AntiStratReport }>): RivalHeadline | null {
  const all = sheets.map((s) => s.report);
  const found = sheets.flatMap(({ map, report }): RivalHeadline[] => {
    const habit = buildHabits({ all, open: { map, lanes: reportLanes(report), report } }).top.find((h) => h.solid);
    return habit ? [{ map, habit, names: report.names, sheets: sheets.length }] : [];
  });
  // One line has room for what they do in most rounds, not for what happens in every third.
  const worth = ({ habit: h }: RivalHeadline) => (h.n * 2 > h.of ? 2 : 0) + (h.answer ? 1 : 0) + wilsonLow(h.n, h.of);
  return found.sort((a, b) => worth(b) - worth(a))[0] ?? null;
}

/** Maps whose sheets are read for one line. */
const MAX_MAPS = 4;

/** From the DB; `maps` in the order the rival's maps are listed. */
export async function loadRivalHeadline(prisma: PrismaClient, ctx: TeamContext, steamIds: string[], maps: string[]): Promise<RivalHeadline | null> {
  // One at a time: a report that isn't cached yet decodes its matches' whole replay.
  const sheets = [];
  for (const map of maps.slice(0, MAX_MAPS)) {
    const { report } = await getRivalMapReport(prisma, ctx, { steamIds }, map);
    if (report) sheets.push({ map, report });
  }
  return rivalHeadline(sheets);
}
