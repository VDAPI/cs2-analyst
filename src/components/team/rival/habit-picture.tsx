import { PlayMap } from "@/components/team/play-map";
import { SIDE_VAR } from "@/components/studio/tones";
import type { RoundBreakdown } from "@/lib/team/antistrat";
import { EARLY_DUEL_S, EARLY_ENTRY_S, type AwpHabit, type Habit, type TempoHabit } from "@/lib/team/habits";
import { shortPlace } from "@/lib/team/map-lanes";
import { laneRoutes } from "@/lib/team/play-map";
import { playOf } from "@/lib/team/plays";
import { approach, spotName } from "@/lib/team/prep";
import { cn } from "@/lib/utils/cn";
import type { SheetContext } from "./prep-grid";

/** Everything a habit has to show in one small picture: where it happens, or when, or how often. */
export function HabitPicture({ ctx, habit: h, label, className }: { ctx: SheetContext; habit: Habit; label: string; className?: string }) {
  if (h.kind === "tempo") return <EntryStrip habit={h} label={label} className={className} />;
  const map = ctx.map && mapMarks(ctx, h);
  if (map)
    return (
      <>
        <PlayMap map={ctx.map!} label={label} focus="marks" aspect={1.35} callouts={ctx.callouts} {...map} className={cn(className, "hidden @[40rem]/studio:block")} />
        {/* On a phone the same thing low and wide: the next statement stays in sight. */}
        <PlayMap map={ctx.map!} label={label} focus="marks" aspect={PHONE_ASPECT} callouts={ctx.callouts} {...map} className="@[40rem]/studio:hidden" />
      </>
    );
  if (h.kind === "awp") return <AwpBars ctx={ctx} habit={h} className={className} />;
  return null;
}

/** Is there anything to open on a phone, or to give a column to? */
export const hasPicture = (ctx: SheetContext, h: Habit) => h.kind === "tempo" || h.kind === "awp" || (ctx.map != null && mapMarks(ctx, h) != null);

/** Width / height of a sheet's map on a phone: under 200 px high at 360 px. */
export const PHONE_ASPECT = 1.9;

type Marks = Pick<React.ComponentProps<typeof PlayMap>, "players" | "routes" | "nades" | "lines">;

/** Duels worth drawing: more only turns into a hedgehog. */
const MAX_DUELS = 9;

function mapMarks(ctx: SheetContext, h: Habit): Marks | null {
  /** Who shot whom: a dot, a line and a cross. */
  const shots = (duels: RoundBreakdown["duels"], side: "T" | "CT") => {
    const drawn = duels.filter((d) => d.k).slice(0, MAX_DUELS);
    return {
      players: drawn.map((d) => ({ x: d.k![0], y: d.k![1], side })),
      lines: drawn.map((d) => ({ from: d.k!, to: d.v, cross: side === "CT" ? ("T" as const) : ("CT" as const) })),
    };
  };
  const standing = (r: RoundBreakdown, keep: (p: RoundBreakdown["positions"][number]) => boolean) =>
    r.positions.flatMap((p) => (p.x != null && p.y != null && keep(p) ? [{ x: p.x, y: p.y, side: "CT" as const }] : []));
  switch (h.kind) {
    case "aim": {
      const r = h.rounds.find((x) => x.site != null && x.site === x.aim);
      return r ? { routes: laneRoutes(playOf(ctx.lanes, r), approach(r)).filter((w) => !w.faint) } : null;
    }
    case "window": {
      const from = h.rounds.flatMap((r) => r.thrown).find((g) => g.type === "SMOKE" && g.x != null && g.fx != null && Math.hypot(g.x - h.x, g.y! - h.y) < 200);
      const smoke = { type: "SMOKE", x: h.x, y: h.y, from: from ? { x: from.fx!, y: from.fy! } : null };
      if (h.mode === "held") {
        const fell = h.rounds.flatMap((r) => r.duels.filter((d) => !d.ours && d.killer && d.s >= h.clearS - 4 && d.s <= h.clearS + 16 && Math.hypot(d.v[0] - h.x, d.v[1] - h.y) < 900));
        return { nades: [smoke], ...shots(fell, "CT") };
      }
      return {
        nades: [smoke],
        players: h.alone ? h.rounds.slice(0, 1).flatMap((r) => standing(r, (p) => spotName(ctx.lanes, p) === h.alone!.spot)) : [],
      };
    }
    case "sign":
      return { nades: h.points.map((p) => ({ type: "SMOKE", ...p })) };
    case "awp":
      return h.spot ? { players: h.rounds.flatMap((r) => (ctx.rounds.includes(r) ? standing(r, (p) => p.steamId === h.steamId && spotName(ctx.lanes, p) === h.spot!.place) : [])) } : null;
    case "opening":
      return shots(h.rounds.flatMap((r) => r.duels.filter((d) => !d.ours && d.killer && d.s <= h.beforeS && d.killer != null)), "T");
    case "thin":
      return { players: h.rounds.slice(0, 1).flatMap((r) => standing(r, () => true)) };
    case "fake": {
      // The round they got in: the grenades on one side, the way they went on the other.
      const r = h.rounds.find((x) => x.site === h.site) ?? h.rounds[0];
      const thrown = r.thrown.filter((g) => (g.type === "SMOKE" || g.type === "MOLOTOV") && g.x != null && shortPlace(ctx.lanes, g.place) === h.place);
      return { nades: thrown.map((g) => ({ type: g.type, x: g.x!, y: g.y! })), routes: laneRoutes(playOf(ctx.lanes, r), approach(r)).filter((w) => !w.faint) };
    }
    case "pick":
      return shots(h.rounds.flatMap((r) => r.duels.filter((d) => !d.ours && d.killer && d.s <= EARLY_DUEL_S && shortPlace(ctx.lanes, d.vPlace) === h.place)), "CT");
    case "push": {
      const kills = h.rounds.flatMap((r) => r.duels.filter((d) => d.k && !d.ours && d.killer && d.s <= EARLY_DUEL_S && shortPlace(ctx.lanes, d.kPlace ?? "") === h.place));
      return kills.length > 0 ? shots(kills, "CT") : null;
    }
    default:
      return null;
  }
}

/** Every entry on the round's clock: the empty stretch on the left is the statement. */
function EntryStrip({ habit, label, className }: { habit: TempoHabit; label: string; className?: string }) {
  const at = (s: number) => `${((Math.min(s, 115) / 115) * 100).toFixed(1)}%`;
  return (
    <div role="img" aria-label={label} className={cn("flex flex-col justify-center bg-[var(--canvas)] px-3 py-3", className)}>
      <div className="relative h-10">
        <span className="absolute inset-y-0 left-0 bg-[var(--surface-3)]" style={{ width: at(EARLY_ENTRY_S) }} />
        {habit.times.map((s, i) => (
          <span key={i} className="absolute inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-[var(--t-gold)]" style={{ left: at(s) }} />
        ))}
      </div>
      <div aria-hidden className="relative mt-1.5 h-3 font-mono text-xs leading-none tabular-nums text-[var(--text-secondary)]">
        <span className="absolute left-0">1:55</span>
        <span className="absolute -translate-x-1/2 text-[var(--text-primary)]" style={{ left: at(EARLY_ENTRY_S + 8) }}>
          1:15
        </span>
        <span className="absolute right-0">0:00</span>
      </div>
    </div>
  );
}

function AwpBars({ ctx, habit: h, className }: { ctx: SheetContext; habit: AwpHabit; className?: string }) {
  const rows = [
    { side: "CT" as const, ...h.defence },
    { side: "T" as const, ...h.attack },
  ].filter((r) => r.of > 0);
  return (
    <dl aria-label={ctx.t("teamRival.unit.awpFull")} className={cn("flex flex-col justify-center gap-2.5 bg-[var(--canvas)] px-3 py-3 font-mono text-xs tabular-nums", className)}>
      <div className="font-sans text-[var(--text-secondary)]">{ctx.t("teamRival.unit.awpFull")}</div>
      {rows.map((r) => (
        <div key={r.side} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2">
          <dt style={{ color: SIDE_VAR[r.side] }}>{r.side}</dt>
          <dd className="col-start-3">
            {r.n}/{r.of}
          </dd>
          <dd aria-hidden className="col-start-2 row-start-1 h-2.5 rounded-full bg-[var(--surface-3)]">
            <span className="block h-full rounded-full" style={{ width: `${(r.n / r.of) * 100}%`, background: SIDE_VAR[r.side] }} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
