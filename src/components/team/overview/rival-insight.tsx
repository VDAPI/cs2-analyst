import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import type { TFunction } from "@/lib/i18n/translate";
import type { TeamContext } from "@/lib/team/load";
import { getRivalMapReport } from "@/lib/team/map-report";
import { rivalHeadline } from "@/lib/team/overview-rival";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { SIDE_VAR } from "@/components/studio/tones";
import { habitView } from "@/components/team/rival/habit-view";

/** Maps whose sheets are read for one line on the overview. */
const MAX_MAPS = 4;

/** The one thing to know about the next rival, as their prep sheet says it; opens the sheet it is on. */
export async function RivalInsight({ t, ctx, rivalId, steamIds, maps }: { t: TFunction; ctx: TeamContext; rivalId: string; steamIds: string[]; maps: string[] }) {
  // One at a time: a report that isn't cached yet decodes its matches' whole replay.
  const sheets = [];
  for (const map of maps.slice(0, MAX_MAPS)) {
    const { report } = await getRivalMapReport(prisma, ctx, { steamIds }, map);
    if (report) sheets.push({ map, report });
  }
  const head = rivalHeadline(sheets);
  if (!head) return null;
  const { habit, map } = head;
  const v = habitView(t, head.names, habit, sheets.length);
  return (
    <Link
      href={`/team/${ctx.team.id}/rivals/${rivalId}?map=${map}`}
      className="group/ins flex min-w-0 items-center gap-3.5 rounded-md focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-sm:w-full sm:flex-1 sm:border-l sm:border-[var(--border)] sm:pl-6"
    >
      <span className="shrink-0">
        <b className="block font-mono text-[34px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: SIDE_VAR[habit.side] }}>
          {v.value}
        </b>
        <span className="mt-1 block text-xs leading-none text-[var(--text-secondary)]">{v.unit}</span>
      </span>
      <span className="min-w-0">
        {!habit.everywhere && <span className="block text-xs text-[var(--text-secondary)]">{mapDisplayName(map)}</span>}
        <span className="block font-display text-lg font-semibold leading-tight group-hover/ins:text-[var(--accent-hover)]">{v.title}</span>
        <span className="mt-0.5 block text-sm leading-snug text-[var(--text-secondary)]">
          {v.facts[0]}
          {v.facts[1] && <span className="max-sm:hidden"> · {v.facts[1]}</span>}
        </span>
        {v.answer && (
          <b className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
            <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            {v.answer}
          </b>
        )}
      </span>
    </Link>
  );
}
