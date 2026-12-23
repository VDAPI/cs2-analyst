import { ArrowDownRight, ArrowUpRight, Check, CircleDashed, Equal, Minus, MoveVertical, Target, type LucideIcon } from "lucide-react";
import type { ChangeKey, FormVerdict, GoalVerdict } from "@/lib/progress/compare";

const GOOD = "var(--good)";
const BAD = "var(--mistake)";
const NEUTRAL = "var(--text-secondary)";
const QUIET = "var(--text-tertiary)";

/** One icon and color per answer, the same in the header, the goals and the metric list. */
export const CHANGE: Record<ChangeKey | GoalVerdict, { icon: LucideIcon; tone: string }> = {
  met: { icon: Check, tone: GOOD },
  onAverage: { icon: Target, tone: NEUTRAL },
  closer: { icon: ArrowUpRight, tone: GOOD },
  better: { icon: ArrowUpRight, tone: GOOD },
  worse: { icon: ArrowDownRight, tone: BAD },
  worseMet: { icon: ArrowDownRight, tone: NEUTRAL },
  swing: { icon: MoveVertical, tone: NEUTRAL },
  flat: { icon: Equal, tone: NEUTRAL },
  alone: { icon: CircleDashed, tone: NEUTRAL },
  few: { icon: Minus, tone: QUIET },
};

/** A goal of the week before the week's first match: nothing to say yet. */
export const WAITING_TONE = NEUTRAL;

/** Before → now itself: only a real change has a color, also when the goal is reached anyway. */
export const lineTone = (change: FormVerdict | null) => (change === "better" ? GOOD : change === "worse" ? BAD : QUIET);

export function ChangeIcon({ change, label }: { change: ChangeKey | GoalVerdict; label: string }) {
  const { icon: Icon, tone } = CHANGE[change];
  return (
    <span title={label} className="inline-flex shrink-0" style={{ color: tone }}>
      <Icon className="h-4 w-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}
