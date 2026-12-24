import { ArrowRight } from "lucide-react";
import { ReplayLink } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { Habit } from "@/lib/team/habits";
import { PLAN_ANY } from "@/lib/team/plan";
import { cn } from "@/lib/utils/cn";
import { Fold, FoldBody, FoldCover } from "./fold";
import { HabitPicture, hasPicture } from "./habit-picture";
import { habitView } from "./habit-view";
import { AddToPlan } from "./plan";
import type { SheetContext } from "./prep-grid";

/** What the captain says out loud before the match: the number, the fact, our answer. Strongest first. */
export function HabitList({ ctx, habits }: { ctx: SheetContext; habits: Habit[] }) {
  return (
    <ol className="flex min-w-0 grow flex-col divide-y divide-[var(--border)]">
      {habits.map((h) => (
        <HabitRow key={h.kind} ctx={ctx} habit={h} />
      ))}
    </ol>
  );
}

function HabitRow({ ctx, habit: h }: { ctx: SheetContext; habit: Habit }) {
  const view = habitView(ctx.t, ctx.names, h, ctx.maps);
  const picture = hasPicture(ctx, h);
  const r = h.rounds[0];
  return (
    <Fold>
      <li className={cn("grid min-w-0 grow grid-cols-[minmax(0,1fr)]", picture && "@[40rem]/studio:grid-cols-[minmax(0,1fr)_168px]")}>
        <div className="flex min-w-0 flex-col justify-center gap-1.5 px-3 py-2.5 sm:px-5 @[40rem]/studio:pr-3">
          <div className="relative -mx-3 -my-2.5 grid min-w-0 grid-cols-[80px_minmax(0,1fr)] gap-x-3 px-3 py-2.5 @[40rem]/studio:m-0 @[40rem]/studio:p-0">
            <div>
              <b className="block font-mono text-[28px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: SIDE_VAR[h.side] }}>
                {view.value}
              </b>
              <span className="mt-1 block whitespace-nowrap font-mono text-xs leading-none text-[var(--text-secondary)]">{view.unit}</span>
              {view.scope && <span className="mt-1 block whitespace-nowrap font-mono text-xs leading-none text-[var(--text-tertiary)]">{view.scope}</span>}
            </div>
            <div className="min-w-0">
              <h3 className="pr-5 font-display text-[17px] font-semibold leading-tight @[40rem]/studio:pr-0">{view.title}</h3>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm leading-snug text-[var(--text-secondary)]">
                {view.facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </p>
              {view.answer && (
                <b className="mt-1 flex items-start gap-1.5 text-[15px] font-semibold leading-tight">
                  <ArrowRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  {view.answer}
                </b>
              )}
            </div>
            <FoldCover title={view.answer ? `${view.title}: ${view.answer}` : view.title} />
          </div>
          <FoldBody wide className="max-[40rem]:mt-2 @[40rem]/studio:pl-[92px]">
            <div className="flex items-center gap-2">
              {r && (
                <>
                  <ReplayLink size="icon" target={{ matchId: r.matchId, round: r.round, tick: r.tick }} className="max-[40rem]:hidden" />
                  <ReplayLink target={{ matchId: r.matchId, round: r.round, tick: r.tick }} className="@[40rem]/studio:hidden" />
                </>
              )}
              <AddToPlan map={h.everywhere || !ctx.map ? PLAN_ANY : ctx.map} side={view.ours} text={view.answer ?? view.title} />
            </div>
          </FoldBody>
        </div>
        {picture && (
          <FoldBody wide className="min-w-0 border-[var(--border)] bg-[var(--canvas)] @[40rem]/studio:border-l">
            <HabitPicture ctx={ctx} habit={h} label={view.title} className="h-full min-h-28 w-full" />
          </FoldBody>
        )}
      </li>
    </Fold>
  );
}
