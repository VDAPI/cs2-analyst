import { ArrowRight } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import type { RivalHeadline } from "@/lib/team/overview-rival";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { SIDE_VAR } from "@/components/studio/tones";
import { habitView } from "@/components/team/rival/habit-view";

/** The one thing to know about a rival, in two short lines of the list; the row opens the sheet it is on. */
export async function RivalLine({ t, found }: { t: TFunction; found: Promise<RivalHeadline | null> }) {
  const head = await found;
  if (!head) return null;
  const { habit, map, sheets } = head;
  const v = habitView(t, head.names, habit, sheets);
  return (
    <p className="grid grid-cols-[4rem_minmax(0,1fr)] items-baseline gap-x-2.5 text-[13px] leading-snug">
      <b className="row-span-2 font-mono text-lg font-semibold leading-none tracking-[-0.04em] tabular-nums" style={{ color: SIDE_VAR[habit.side] }}>
        {v.value}
        <span className="mt-1 block font-sans text-xs font-normal leading-none tracking-normal text-[var(--text-tertiary)]">{v.unit}</span>
      </b>
      <span className="font-semibold">
        {sheets > 1 && !habit.everywhere && <span className="font-normal text-[var(--text-secondary)]">{mapDisplayName(map)}: </span>}
        {v.title}
      </span>
      <span className="col-start-2 text-[var(--text-secondary)]">
        {v.answer ? (
          <>
            <ArrowRight aria-hidden className="mr-1 inline h-3 w-3 align-[-1px]" />
            {v.answer}
          </>
        ) : (
          v.facts[0]
        )}
      </span>
    </p>
  );
}
