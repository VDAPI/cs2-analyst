import { CellMap, type SheetContext } from "./prep-grid";
import { cellView } from "./cell-view";
import { PlanPrint } from "./plan";
import { PrintSheet } from "./print-sheet";
import { watchView } from "./watch-list";
import type { PrepCell, Watch } from "@/lib/team/prep";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** The match card on one A4: both pistols with maps, every other moment in a line, the plan with room to write. */
export function SheetPrint({ ctx, cells, watch, sample }: { ctx: SheetContext; cells: PrepCell[]; watch: Watch[]; sample: string }) {
  const { t } = ctx;
  const column = (side: PrepCell["side"]) => cells.filter((c) => c.side === side && c.of > 0).map((cell) => ({ cell, view: cellView(t, ctx.locale, ctx.lanes, cell) }));
  return (
    <PrintSheet>
      <header className="mb-3 flex items-baseline justify-between border-b-2 border-current pb-1">
        <h1 className="text-xl font-bold">
          {ctx.rival.name}: {mapDisplayName(ctx.map)}
        </h1>
        <span>{sample}</span>
      </header>
      <div className="grid grid-cols-2 gap-x-6">
        {(["T", "CT"] as const).map((side) => (
          <div key={side} className="space-y-3">
            {column(side).map(({ cell, view }) => (
              <section key={cell.moment} className="break-inside-avoid border-b border-current/20 pb-2">
                <p>
                  {view.moment}, {view.side}
                </p>
                <h2 className="text-sm font-bold">
                  {view.title} <span className="font-mono">{view.value} {view.unit}</span>
                </h2>
                <p>{view.facts.join(" · ")}</p>
                {view.nades.length > 0 && <p>{view.nades.map((n) => n.text).join(" · ")}</p>}
                {cell.moment === "pistol" && cell.sample && view.kind !== "noHit" && <CellMap ctx={ctx} cell={cell} view={view} size="sm" className="mt-1" />}
              </section>
            ))}
          </div>
        ))}
      </div>
      {watch.length > 0 && (
        <section className="mt-3 break-inside-avoid">
          <h2 className="text-sm font-bold">{t("teamRival.watchTitle")}</h2>
          <ul>
            {watch.map((w) => {
              const v = watchView(t, ctx.lanes, ctx.names, w);
              return (
                <li key={w.kind} className="flex gap-3 border-t border-current/20 py-1">
                  <span className="w-36 shrink-0 font-mono">
                    {v.value} {v.unit}
                  </span>
                  <span className="flex-1">{v.title}</span>
                  {v.answer ? <b>{v.answer}</b> : <span>{v.effect}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="mt-3 break-inside-avoid">
        <h2 className="text-sm font-bold">{t("teamRival.planTitle")}</h2>
        <PlanPrint map={ctx.map} />
      </section>
    </PrintSheet>
  );
}
