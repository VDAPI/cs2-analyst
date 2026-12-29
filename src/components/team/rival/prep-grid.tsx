import { PlayMap, type PlayMapCallout } from "@/components/team/play-map";
import { ReplayLink } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { TFunction } from "@/lib/i18n/translate";
import type { AntiStratReport, RoundBreakdown } from "@/lib/team/antistrat";
import { boardFromRound } from "@/lib/team/board";
import { roundClock } from "@/lib/team/breakdown-text";
import { laneRoutes } from "@/lib/team/play-map";
import { playOf } from "@/lib/team/plays";
import { approach, type PrepCell } from "@/lib/team/prep";
import { cn } from "@/lib/utils/cn";
import { getMapConfig } from "@/lib/utils/maps";
import { cellView, type CellView } from "./cell-view";
import { PHONE_ASPECT } from "./habit-picture";
import { Fold, FoldBody, FoldCover, MapToggle } from "./fold";
import { ToBoard } from "./to-board";

export interface SheetContext {
  t: TFunction;
  /** The open map; null = one they have no demo on. */
  map: string | null;
  /** Its key for position names. */
  lanes: string;
  /** Rounds on that map. */
  rounds: RoundBreakdown[];
  /** Maps the habits of the team are counted over. */
  maps: number;
  names: AntiStratReport["names"];
  callouts: PlayMapCallout[];
  teamId: string;
  rival: { id: string; name: string };
}

const NADE_DOT: Record<string, string> = { SMOKE: "bg-[var(--smoke)]", MOLOTOV: "bg-[var(--molotov)]", FLASH: "bg-[var(--flash)]", HE: "bg-[var(--he)]" };

/**
 * `pistol`: one under the other, words over a low map, beside it once the
 * sheet is wide; `full`: words over a large map, attack next to defence;
 * `rare`: words, the map on request.
 */
export type CellLook = "pistol" | "full" | "rare";

export function PrepGrid({ ctx, cells, look }: { ctx: SheetContext; cells: PrepCell[]; look: CellLook }) {
  const seen = cells.filter((c) => c.of > 0);
  return (
    <div className={cn("grid min-w-0 grow grid-cols-[minmax(0,1fr)] gap-px bg-[var(--border)]", look !== "pistol" && "@[40rem]/studio:grid-cols-2")}>
      {seen.map((c, i) => (
        <Cell key={`${c.moment}${c.side}`} ctx={ctx} cell={c} look={look} start={look === "pistol" && i === 0} />
      ))}
      {look !== "pistol" && seen.length % 2 > 0 && <div aria-hidden className="hidden bg-[var(--surface-1)] @[40rem]/studio:block" />}
    </div>
  );
}

const hasMap = (c: PrepCell) => !!c.sample && (c.side === "T" ? c.sample.site != null : c.sample.positions.some((p) => p.x != null));

/** The picture of a cell: the typical round, with the grenades that come back. */
export function CellMap({ ctx, cell, view, aspect, className }: { ctx: SheetContext; cell: PrepCell; view: CellView; aspect?: number; className?: string }) {
  const r = cell.sample!;
  return (
    <PlayMap
      map={ctx.map!}
      label={ctx.t("teamRival.mapAlt", { moment: view.moment, side: view.side, title: view.title })}
      focus="marks"
      aspect={aspect}
      callouts={ctx.callouts}
      routes={cell.side === "T" ? laneRoutes(playOf(ctx.lanes, r), approach(r)).filter((w) => !w.faint) : []}
      players={cell.side === "CT" ? r.positions.flatMap((p) => (p.x != null && p.y != null ? [{ x: p.x, y: p.y, side: "CT" as const, name: ctx.names[p.steamId] }] : [])) : []}
      // How often is in the list beside the map; numbers on it would cover the names.
      nades={cell.nades.flatMap((n) => n.marks).map((n) => ({ type: n.type, x: n.x, y: n.y, from: n.from }))}
      className={className}
    />
  );
}

/** What, who, when, how often: one grenade a row, so the eye runs down the columns. */
function Nades({ view }: { view: CellView }) {
  if (view.nades.length === 0) return null;
  return (
    <ul className="mt-2 grid min-w-0 content-start gap-y-1 text-[13px] leading-5">
      {view.nades.map((n, i) => (
        <li key={i} className="flex min-w-0 items-center gap-2">
          <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", NADE_DOT[n.type] ?? NADE_DOT.SMOKE)} />
          <span className="min-w-0 truncate">{n.name}</span>
          {/* The thrower gives way first: what lands where is the point. */}
          <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">{n.who}</span>
          <span className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
            {n.clock}
            {n.share && <span className="ml-2.5 text-[var(--text-primary)]">{n.share}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Cell({ ctx, cell, look, start }: { ctx: SheetContext; cell: PrepCell; look: CellLook; /** Open on a phone. */ start: boolean }) {
  const { t } = ctx;
  const view = cellView(t, ctx.names, cell);
  const color = SIDE_VAR[cell.side];
  const r = cell.sample;
  const drawn = hasMap(cell);
  const name = `${view.moment}, ${view.side}`;
  const beside = look === "pistol";

  const board = ctx.map && r && r.positions.length > 0 && (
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
        cell.nades.flatMap((n) => n.marks),
        { setup: `${name}: ${view.title}`, utility: view.nades.map((n) => `${n.name} ${n.clock}`).join(", ") }
      )}
    />
  );
  const replay = r && <ReplayLink target={{ matchId: r.matchId, round: r.round, tick: r.tick }} time={r.hitS != null ? roundClock(r.hitS) : undefined} />;

  return (
    <Fold start={start}>
      <section aria-label={name} className={cn("flex min-w-0 flex-col bg-[var(--surface-1)]", beside && "grow @[84rem]/studio:grid @[84rem]/studio:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]")}>
        <div className={cn("relative flex min-w-0 flex-col px-3 py-2.5 sm:px-5", beside && "@[84rem]/studio:pr-3")}>
          <header className="flex min-w-0 items-center gap-2 @[40rem]/studio:min-h-8">
            <h3 className="min-w-0 text-sm font-medium text-[var(--text-secondary)]">
              {view.moment} <span style={{ color }}>{view.side}</span>
            </h3>
            <span className={cn("ml-auto hidden shrink-0 items-center gap-2 @[40rem]/studio:flex", beside && "@[84rem]/studio:hidden")}>
              {board}
              {drawn && look === "rare" && <MapToggle title={name} />}
              {replay}
            </span>
          </header>
          <div className={cn("mt-1 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-5", "@[52rem]/studio:grid-cols-[minmax(0,1fr)_19rem]", beside && "@[84rem]/studio:grid-cols-[minmax(0,1fr)]")}>
            <p className={cn("col-span-full pr-5 font-display text-[19px] font-semibold leading-tight @[40rem]/studio:pr-0", look === "full" && "@[40rem]/studio:text-[22px]")}>{view.title}</p>
            {view.figures.length > 0 && (
              <p className="col-span-full mt-1.5 flex flex-wrap items-baseline gap-x-4 text-sm text-[var(--text-secondary)]">
                {view.figures.map((f, i) => (
                  <span key={f.label} className="whitespace-nowrap">
                    {f.label}{" "}
                    <b className="font-mono text-2xl font-semibold leading-none tracking-[-0.04em] tabular-nums text-[var(--text-primary)]" style={i === 0 && view.figures.length > 1 ? { color } : undefined}>
                      {f.value}
                    </b>
                  </span>
                ))}
                {view.second && <span className="text-[var(--text-primary)]">{view.second}</span>}
              </p>
            )}
            <p className={cn("flex flex-wrap content-start gap-x-3 gap-y-0.5 text-sm leading-snug text-[var(--text-secondary)]", view.figures.length > 0 ? "mt-1.5" : "mt-0.5")}>
              {view.result && <b className="font-medium text-[var(--text-primary)]">{view.result}</b>}
              {view.facts.map((f) => (
                <span key={f}>{f}</span>
              ))}
            </p>
            <Nades view={view} />
          </div>
          {beside && (
            <div className="mt-auto hidden items-center gap-2 pt-2.5 @[84rem]/studio:flex">
              {replay}
              {board}
            </div>
          )}
          {r && <FoldCover title={`${name}: ${view.title}`} />}
        </div>
        {r && (
          <FoldBody className="@[40rem]/studio:hidden">
            <div className="flex items-center gap-2 px-3 pb-2.5">
              {replay}
              {board}
            </div>
          </FoldBody>
        )}
        {/* At the bottom of the row: the two maps of a pair end, and so start, level. */}
        {drawn && (
          <FoldBody wide={look !== "rare"} className={cn("mt-auto", beside && "min-w-0 bg-[var(--canvas)] @[84rem]/studio:mt-0 @[84rem]/studio:grid @[84rem]/studio:content-center")}>
            <CellMap ctx={ctx} cell={cell} view={view} aspect={beside ? 0.95 : 1.35} className={beside ? "hidden @[84rem]/studio:block" : "hidden @[40rem]/studio:block"} />
            <CellMap ctx={ctx} cell={cell} view={view} aspect={look === "full" ? 1.5 : PHONE_ASPECT} className={beside ? "@[84rem]/studio:hidden" : "@[40rem]/studio:hidden"} />
          </FoldBody>
        )}
      </section>
    </Fold>
  );
}
