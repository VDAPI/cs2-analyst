import { ArrowRight } from "lucide-react";
import { ReplayLink } from "@/components/studio";
import type { Habit } from "@/lib/team/habits";
import { PLAN_ANY } from "@/lib/team/plan";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { Fold, FoldBody, FoldCover } from "./fold";
import { HabitPicture, hasPicture } from "./habit-picture";
import { habitColor, habitView } from "./habit-view";
import { AddToPlan } from "./plan";
import type { SheetContext } from "./prep-grid";

/** From this many on the rows share the height of the pistols next to them; fewer would be stretched into empty boxes. */
const FILL_FROM = 4;

/** What the captain says out loud before the match: the number, the fact, our answer. Strongest first. */
export function HabitList({ ctx, habits }: { ctx: SheetContext; habits: Habit[] }) {
  const fill = habits.length >= FILL_FROM;
  return (
    <ol className={cn("flex min-w-0 grow flex-col divide-y divide-[var(--border)]", !fill && "[&>li:last-child]:border-b")}>
      {habits.map((h, i) => (
        <HabitRow key={h.kind} ctx={ctx} habit={h} first={i === 0} fill={fill} />
      ))}
    </ol>
  );
}

function HabitRow({ ctx, habit: h, first, fill }: { ctx: SheetContext; habit: Habit; first: boolean; fill: boolean }) {
  const view = habitView(ctx.t, ctx.names, h, ctx.maps);
  const picture = hasPicture(ctx, h);
  const r = h.rounds[0];
  return (
    <Fold start={first}>
      <li className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)]", fill && "grow", picture && "@[40rem]/studio:grid-cols-[minmax(0,1fr)_168px]")}>
        <div className="flex min-w-0 flex-col justify-center gap-1.5 px-3 py-2.5 sm:px-5 @[40rem]/studio:pr-3">
          <div className="relative -mx-3 -my-2.5 grid min-w-0 grid-cols-[80px_minmax(0,1fr)] gap-x-3 px-3 py-2.5 @[40rem]/studio:m-0 @[40rem]/studio:p-0">
            <div>
              <b className="block font-mono text-[28px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: habitColor(h) }}>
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
              {view.answer && <AddToPlan map={h.everywhere || !ctx.map ? PLAN_ANY : ctx.map} side={view.ours} text={view.answer} />}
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

/** A map without a demo: what they do on every map, side by side, each map's own count under it. */
export function HabitCards({ ctx, habits }: { ctx: SheetContext; habits: Habit[] }) {
  return (
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-px bg-[var(--border)] @[60rem]/studio:auto-cols-fr @[60rem]/studio:grid-flow-col @[60rem]/studio:grid-cols-none">
      {habits.map((h) => {
        const view = habitView(ctx.t, ctx.names, h, ctx.maps);
        const r = h.rounds[0];
        return (
          <li key={h.kind} className="flex min-w-0 flex-col bg-[var(--surface-1)]">
            <div className="flex grow flex-col gap-2 px-3 py-4 sm:px-5">
              <div className="flex items-baseline gap-2">
                <b className="font-mono text-[34px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: habitColor(h) }}>
                  {view.value}
                </b>
                <span className="font-mono text-xs text-[var(--text-secondary)]">{view.unit}</span>
              </div>
              <h3 className="font-display text-[19px] font-semibold leading-tight">{view.title}</h3>
              <p className="flex flex-wrap gap-x-3 text-sm leading-snug text-[var(--text-secondary)]">
                {view.facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </p>
              {view.answer && (
                <b className="flex items-start gap-1.5 text-[15px] font-semibold leading-tight">
                  <ArrowRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  {view.answer}
                </b>
              )}
              <div className="mt-auto flex items-center gap-2 pt-2">
                {r && <ReplayLink size="icon" target={{ matchId: r.matchId, round: r.round, tick: r.tick }} />}
                {view.answer && <AddToPlan map={PLAN_ANY} side={view.ours} text={view.answer} />}
              </div>
            </div>
            {(h.perMap?.length ?? 0) > 1 && (
              <dl className="grid border-t border-[var(--border)] text-sm">
                {h.perMap!.map((m) => (
                  <div key={m.map} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3rem] items-center gap-3 px-3 py-2 sm:px-5">
                    <dt className="truncate">{mapDisplayName(m.map)}</dt>
                    <dd aria-hidden className="h-2 rounded-full bg-[var(--surface-3)]">
                      <span className="block h-full rounded-full" style={{ width: `${(m.n / m.of) * 100}%`, background: habitColor(h) }} />
                    </dd>
                    <dd className="text-right font-mono tabular-nums">
                      {m.n}/{m.of}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ol>
  );
}
