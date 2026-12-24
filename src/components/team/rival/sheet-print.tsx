import { mapDisplayName } from "@/lib/utils/mapNames";
import type { BuyHabit, Habit } from "@/lib/team/habits";
import { PLAN_ANY } from "@/lib/team/plan";
import type { PrepCell } from "@/lib/team/prep";
import { cellView } from "./cell-view";
import { habitView } from "./habit-view";
import { PlanPrint } from "./plan";
import { CellMap, type SheetContext } from "./prep-grid";
import { PrintSheet } from "./print-sheet";

/** The match card on one A4: what matters, both pistols and both full buys, the plan with room to write. */
export function SheetPrint({ ctx, cells, habits, buy, sample }: { ctx: SheetContext; cells: PrepCell[]; habits: Habit[]; buy: BuyHabit | null; sample: string }) {
  const { t } = ctx;
  const shown = cells.filter((c) => c.of > 0 && (c.moment === "pistol" || c.moment === "full"));
  return (
    <PrintSheet>
      <header className="mb-2 flex items-baseline justify-between border-b-2 border-current pb-1">
        <h1 className="text-xl font-bold">
          {ctx.rival.name}: {ctx.map ? mapDisplayName(ctx.map) : t("teamRival.anyMap")}
        </h1>
        <span>{sample}</span>
      </header>
      <section className="break-inside-avoid">
        <h2 className="text-sm font-bold">{t("teamRival.topTitle")}</h2>
        <ul>
          {[...habits, ...(buy && !habits.includes(buy) ? [buy] : [])].map((h) => {
            const v = habitView(t, ctx.names, h, ctx.maps);
            return (
              <li key={h.kind} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-current/20 py-1">
                <b className="font-mono text-sm">{v.value}</b>
                <span>
                  <b>{v.title}</b> {[...v.facts, ...(v.scope ? [v.scope] : [])].join(" · ")}
                </span>
                {v.answer && <b>→ {v.answer}</b>}
              </li>
            );
          })}
        </ul>
      </section>
      {shown.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 border-t-2 border-current pt-2">
          {shown.map((cell) => {
            const view = cellView(t, ctx.names, cell);
            return (
              <section key={`${cell.moment}${cell.side}`} className="break-inside-avoid">
                <p>
                  {view.moment}, {view.side}
                </p>
                <h2 className="text-sm font-bold">{view.title}</h2>
                <p>{[...view.figures.map((f) => `${f.label} ${f.value}`), ...(view.result ? [view.result] : []), ...(view.second ? [view.second] : []), ...view.facts].join(" · ")}</p>
                <ul>
                  {view.nades.map((n, i) => (
                    <li key={i}>
                      <span className="font-mono">
                        {n.clock} {n.share}
                      </span>{" "}
                      {n.name}, {n.who}
                    </li>
                  ))}
                </ul>
                {cell.moment === "pistol" && cell.sample && (cell.side === "CT" || cell.sample.site) && <CellMap ctx={ctx} cell={cell} view={view} size="sm" aspect={1.6} className="mt-1" />}
              </section>
            );
          })}
        </div>
      )}
      <section className="mt-2 break-inside-avoid border-t-2 border-current pt-2">
        <h2 className="text-sm font-bold">{t("teamRival.planTitle")}</h2>
        <PlanPrint map={ctx.map ?? PLAN_ANY} />
      </section>
    </PrintSheet>
  );
}
