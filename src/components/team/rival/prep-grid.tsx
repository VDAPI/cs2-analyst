import { PlayMap, type PlayMapCallout } from "@/components/team/play-map";
import { ReplayLink } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { boardFromRound } from "@/lib/team/board";
import { roundClock } from "@/lib/team/breakdown-text";
import { laneRoutes } from "@/lib/team/play-map";
import { playOf } from "@/lib/team/plays";
import type { PrepCell } from "@/lib/team/prep";
import { cn } from "@/lib/utils/cn";
import { getMapConfig } from "@/lib/utils/maps";
import { cellView, momentName, sideName, type CellView } from "./cell-view";
import { Fold, FoldBody, FoldCover, MapToggle } from "./fold";
import { ToBoard } from "./to-board";

export interface SheetContext {
  t: TFunction;
  locale: Locale;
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
 * Moments of a half, their attack next to their defence. The pair shares a
 * row, so the two maps start level; on a phone one follows the other.
 */
export function PrepGrid({ ctx, cells }: { ctx: SheetContext; cells: PrepCell[] }) {
  const { t } = ctx;
  const seen = cells.filter((c) => c.of > 0);
  const missing = cells.filter((c) => c.of === 0);
  return (
    // A longer column beside it leaves room at the bottom: the maps' own black fills it.
    <div className="min-w-0 grow bg-[var(--canvas)]">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-px bg-[var(--border)] @[40rem]/studio:grid-cols-2">
        {seen.map((c) => (
          <Cell key={`${c.moment}${c.side}`} ctx={ctx} cell={c} />
        ))}
        {seen.length % 2 > 0 && <div aria-hidden className="hidden bg-[var(--surface-1)] @[40rem]/studio:block" />}
      </div>
      {missing.length > 0 && (
        <p className={cn("bg-[var(--surface-1)] px-3 py-2.5 text-[13px] leading-snug text-[var(--text-secondary)] sm:px-5", seen.length > 0 && "border-t border-[var(--border)]")}>
          {t("teamRival.missing", { list: missing.map((c) => `${momentName(t, c.moment).toLowerCase()} ${sideName(t, c.side)}`).join(" · ") })}
        </p>
      )}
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
      // Only a grenade that is missing in some of the rounds gets its number; on a small map it would cover the names.
      nades={cell.nades.map((n) => ({ type: n.type, x: n.x, y: n.y, from: n.from, badge: size === "md" && n.n < n.of ? `${n.n}/${n.of}` : undefined }))}
      className={className}
    />
  );
}

function Cell({ ctx, cell }: { ctx: SheetContext; cell: PrepCell }) {
  const { t } = ctx;
  const view = cellView(t, ctx.locale, ctx.lanes, cell);
  const label = (
    <h3 className="min-w-0 font-display text-[15px] font-semibold leading-tight">
      <span className="mr-1">{view.moment}</span>{" "}
      <span className="font-sans text-sm font-medium" style={{ color: SIDE_VAR[cell.side] }}>
        {view.side}
      </span>
    </h3>
  );

  const r = cell.sample;
  const big = cell.moment === "pistol" || cell.moment === "full";
  const drawn = hasMap(view, cell);
  const board = r && r.positions.length > 0 && (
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
  );

  const replay = r && <ReplayLink target={{ matchId: r.matchId, round: r.round, tick: r.tick }} time={r.hitS != null ? roundClock(r.hitS) : undefined} />;

  return (
    <Fold>
      <section className="flex min-w-0 flex-col bg-[var(--surface-1)]">
        <div className="relative px-3 py-2.5 sm:px-5 @[40rem]/studio:pt-2">
          <header className="flex min-w-0 items-center gap-2 @[40rem]/studio:min-h-9">
            {label}
            <span className="ml-auto hidden shrink-0 items-center gap-2 @[40rem]/studio:flex">
              {board}
              {drawn && !big && <MapToggle title={`${view.moment}, ${view.side}`} />}
              {replay}
            </span>
          </header>
          <div className="mt-1 grid min-w-0 grid-cols-[84px_minmax(0,1fr)] items-start gap-x-2 @[40rem]/studio:mt-2">
            <div>
              <b
                className={cn("block font-mono text-[28px] font-semibold leading-none tracking-[-0.05em] tabular-nums", big && "@[40rem]/studio:text-4xl/none", view.kind === "example" && "text-[var(--text-secondary)]")}
                style={view.kind === "example" ? undefined : { color: SIDE_VAR[cell.side] }}
              >
                {view.value}
              </b>
              <span className="mt-1 block whitespace-nowrap font-mono text-xs leading-none text-[var(--text-secondary)]">{view.unit}</span>
            </div>
            <div className="min-w-0">
              <p className={cn("font-display text-[17px] font-semibold leading-tight", big && "@[40rem]/studio:text-xl/tight")}>{view.title}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm leading-snug text-[var(--text-secondary)]">
                {view.facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </p>
            </div>
            {view.nades.length > 0 && (
              <ul className="col-span-2 mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] leading-4">
                {view.nades.map((n) => (
                  <li key={n.text} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", NADE_DOT[n.type] ?? NADE_DOT.SMOKE)} />
                    {n.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {r && <FoldCover title={`${view.moment}, ${view.side}: ${view.title}`} />}
        </div>
        {r && (
          <FoldBody className="@[40rem]/studio:hidden">
            <div className="flex items-center justify-end gap-2 px-3 pb-2.5">
              {board}
              {replay}
            </div>
          </FoldBody>
        )}
        {/* At the bottom of the row: the two maps of a pair end, and so start, level. */}
        {drawn && (
          <FoldBody wide={big} className="mt-auto">
            <CellMap ctx={ctx} cell={cell} view={view} size={cell.moment === "full" ? "md" : "sm"} aspect={1.18} />
          </FoldBody>
        )}
      </section>
    </Fold>
  );
}
