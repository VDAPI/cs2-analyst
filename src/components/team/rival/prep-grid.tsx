import { PlayMap, type PlayMapCallout } from "@/components/team/play-map";
import { ReplayLink } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { TFunction } from "@/lib/i18n/translate";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { boardFromRound } from "@/lib/team/board";
import { roundClock } from "@/lib/team/breakdown-text";
import { laneRoutes } from "@/lib/team/play-map";
import { playOf } from "@/lib/team/plays";
import type { PrepCell } from "@/lib/team/prep";
import { cn } from "@/lib/utils/cn";
import { getMapConfig } from "@/lib/utils/maps";
import { cellView, type CellView } from "./cell-view";
import { ToBoard } from "./to-board";

export interface SheetContext {
  t: TFunction;
  /** The map itself, and its key for position names. */
  map: string;
  lanes: string;
  names: AntiStratReport["names"];
  callouts: PlayMapCallout[];
  teamId: string;
  rival: { id: string; name: string };
}

const NADE_DOT: Record<string, string> = { SMOKE: "bg-[var(--smoke)]", MOLOTOV: "bg-[var(--molotov)]", FLASH: "bg-[var(--flash)]", HE: "bg-[var(--he)]" };

/**
 * The sheet: what they do when they attack and when they defend, in the order
 * a half goes. Pistols and full buys get a big map, the rounds after a pistol
 * a small one. On a phone both sides of a moment follow each other.
 */
export function PrepGrid({ ctx, cells }: { ctx: SheetContext; cells: PrepCell[] }) {
  return (
    <div className="flex min-w-0 flex-col @[60rem]/studio:grid @[60rem]/studio:grid-cols-2 @[60rem]/studio:divide-x @[60rem]/studio:divide-[var(--border)]">
      {(["T", "CT"] as const).map((side) => (
        <div key={side} className="contents @[60rem]/studio:flex @[60rem]/studio:min-w-0 @[60rem]/studio:flex-col">
          {cells.map((c, i) => c.side === side && <Cell key={c.moment} ctx={ctx} cell={c} order={i} />)}
        </div>
      ))}
    </div>
  );
}

const hasMap = (view: CellView, c: PrepCell) => !!c.sample && view.kind !== "noHit" && (c.side === "T" ? c.sample.site != null : c.sample.positions.some((p) => p.x != null));

/** The picture of a cell: the typical round, with the grenades that come back. */
export function CellMap({ ctx, cell, view, size, aspect, className }: { ctx: SheetContext; cell: PrepCell; view: CellView; size: "sm" | "md"; aspect?: number; className?: string }) {
  const r = cell.sample!;
  return (
    <PlayMap
      map={ctx.map}
      label={ctx.t("teamRival.mapAlt", { moment: view.moment, side: view.side, title: view.title })}
      size={size}
      focus="marks"
      aspect={aspect}
      callouts={ctx.callouts}
      routes={cell.side === "T" ? laneRoutes(playOf(ctx.lanes, r), r) : []}
      players={cell.side === "CT" ? r.positions.flatMap((p) => (p.x != null && p.y != null ? [{ x: p.x, y: p.y, side: "CT" as const, name: ctx.names[p.steamId] }] : [])) : []}
      // On a small map the numbers would cover the names; the list next to it has the grenades.
      nades={cell.nades.map((n) => ({ type: n.type, x: n.x, y: n.y, from: n.from, badge: size === "md" && n.of > 1 ? `${n.n}/${n.of}` : undefined }))}
      className={className}
    />
  );
}

function Cell({ ctx, cell, order }: { ctx: SheetContext; cell: PrepCell; order: number }) {
  const { t } = ctx;
  const view = cellView(t, ctx.lanes, cell);
  const label = (
    <h3 className="min-w-0 font-display text-[15px] font-semibold leading-tight">
      <span className="mr-1">{view.moment}</span>{" "}
      <span className="font-sans text-sm font-medium" style={{ color: SIDE_VAR[cell.side] }}>
        {view.side}
      </span>
    </h3>
  );
  if (view.kind === "empty") {
    return (
      <section style={{ order }} className="flex min-h-11 flex-wrap items-center gap-x-3 border-b border-[var(--border)] px-3 py-2 opacity-70 sm:px-5">
        {label}
        <span className="ml-auto text-sm text-[var(--text-secondary)]">{view.title}</span>
      </section>
    );
  }

  const r = cell.sample;
  const big = cell.moment === "pistol" || cell.moment === "full";
  const drawn = hasMap(view, cell);
  const nades = (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] leading-4">
      {view.nades.map((n) => (
        <li key={n.text} className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", NADE_DOT[n.type] ?? NADE_DOT.SMOKE)} />
          {n.text}
        </li>
      ))}
    </ul>
  );

  return (
    <section style={{ order }} className="flex min-w-0 flex-col border-b border-[var(--border)] last:grow @[60rem]/studio:last:border-b-0">
      <header className="flex min-h-14 min-w-0 items-center gap-2 px-3 pt-1 sm:px-5">
        {label}
        {r && (
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {r.positions.length > 0 && (
              <ToBoard
                teamId={ctx.teamId}
                rivalId={ctx.rival.id}
                map={ctx.map}
                rivalSide={cell.side}
                name={`${ctx.rival.name}: ${view.title}`}
                data={boardFromRound(
                  getMapConfig(ctx.map) ?? null,
                  cell.side,
                  r.positions.map((p) => ({ name: ctx.names[p.steamId] ?? "", x: p.x, y: p.y })),
                  cell.nades,
                  { setup: `${view.moment}, ${view.side}: ${view.title}`, utility: view.nades.map((n) => n.text).join(", ") }
                )}
              />
            )}
            <ReplayLink target={{ matchId: r.matchId, round: r.round, tick: r.tick }} time={r.hitS != null ? roundClock(r.hitS) : undefined} />
          </span>
        )}
      </header>
      <div className={cn("grow", drawn ? (big ? "flex flex-col" : "sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start") : undefined)}>
        <div className="flex min-w-0 flex-col gap-2.5 px-3 pb-3 sm:px-5">
          <div className="grid min-w-0 grid-cols-[84px_minmax(0,1fr)] items-start gap-x-3">
            <div>
              <b
                className={cn("block font-mono font-semibold tracking-[-0.05em] tabular-nums", big ? "text-4xl leading-none" : "text-[28px] leading-none", view.kind === "example" && "text-[var(--text-secondary)]")}
                style={view.kind === "example" ? undefined : { color: SIDE_VAR[cell.side] }}
              >
                {view.value}
              </b>
              <span className="mt-1.5 block whitespace-nowrap font-mono text-xs leading-none text-[var(--text-secondary)]">{view.unit}</span>
            </div>
            <div className="min-w-0">
              <p className={cn("font-display font-semibold leading-tight", big ? "text-xl" : "text-[17px]")}>{view.title}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-sm leading-snug text-[var(--text-secondary)]">
                {view.facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </p>
            </div>
          </div>
          {/* A big cell keeps the line even without grenades, so the two maps start level. */}
          {(view.nades.length > 0 || (big && drawn)) && <div className={big ? "min-h-4" : undefined}>{nades}</div>}
        </div>
        {/* The map's own black fills what is left of the column. */}
        {drawn && <CellMap ctx={ctx} cell={cell} view={view} size={big ? "md" : "sm"} aspect={1.18} className={big ? "grow items-start" : undefined} />}
      </div>
    </section>
  );
}
