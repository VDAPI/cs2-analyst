/**
 * The one habit of the next rival worth saying on the team's overview: the
 * strongest one of their prep sheets, over every map we have demos of, so the
 * overview never says anything the sheet doesn't.
 */
import type { AntiStratReport } from "./antistrat";
import { reportLanes } from "./breakdown-text";
import { buildHabits, type Habit } from "./habits";
import { wilsonLow } from "./wilson";

export interface RivalHeadline {
  /** The sheet it is on. */
  map: string;
  habit: Habit;
  names: AntiStratReport["names"];
}

/** `sheets` in the order the rival's maps are listed. Null when nothing is certain yet. */
export function rivalHeadline(sheets: Array<{ map: string; report: AntiStratReport }>): RivalHeadline | null {
  const all = sheets.map((s) => s.report);
  const found = sheets.flatMap(({ map, report }): RivalHeadline[] => {
    const habit = buildHabits({ all, open: { map, lanes: reportLanes(report, map), report } }).top.find((h) => h.solid);
    return habit ? [{ map, habit, names: report.names }] : [];
  });
  const worth = ({ habit: h }: RivalHeadline) => (h.answer ? 1 : 0) + wilsonLow(h.n, h.of);
  return found.sort((a, b) => worth(b) - worth(a))[0] ?? null;
}
