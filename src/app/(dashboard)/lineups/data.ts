import { canTrain, flightMeters, setposCommand, type Lineup } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { Better } from "@/lib/lineups/better";
import type { SeenMatch } from "@/lib/lineups/load";
import { clockRange, effectOf, knowsIt, worthKeeping, type MixedThrows, type SeenThrow, type WayInMatches } from "@/lib/lineups/view";
import type { FinalSide } from "@/lib/team/roster";
import { defaultLineup } from "@/lib/team/viewer-side";
import type { ItemThrow, LineupItem, Px } from "@/components/lineups/types";

export interface ItemContext {
  config: RadarConfig | null;
  names: ReadonlyMap<string, string>;
  mastered: ReadonlySet<string>;
  inSet: ReadonlySet<string>;
  /** For the ways to be changed, by key: from `loadBetter`. */
  better?: ReadonlyMap<string, Better | null>;
  /** The rivals' throws: facts only, no advice on what they should change. */
  rivals?: boolean;
}

export const toPx = (config: RadarConfig | null, p: Point3): Px => {
  const { x, y } = makeWorldToCanvas(config, 1024)(p.x, p.y, p.z);
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
};

const nameIn = (ctx: ItemContext, id: string) => ctx.names.get(id) ?? "?";

const itemThrows = (throws: SeenThrow[], ctx: ItemContext): ItemThrow[] =>
  throws.map((t) => ({ matchId: t.matchId, round: t.round, tick: t.tick, clock: t.clock, steamId: t.steamId, name: nameIn(ctx, t.steamId), verdict: t.verdict, start: toPx(ctx.config, t) }));

const sideOfThrows = (throws: SeenThrow[]): LineupItem["side"] => (throws.every((t) => t.side === throws[0]?.side) ? (throws[0]?.side ?? "both") : "both");

const changeOf = ({ key, change }: { key: string; change: number }, ctx: ItemContext): Pick<LineupItem, "change" | "better"> => {
  if (ctx.rivals || change === 0) return { change: 0 };
  const b = ctx.better?.get(key);
  return { change, better: b && { key: b.way.key, matchId: b.matchId, type: b.way.type, to: b.way.landPlace, from: b.way.throwPlace, effect: b.effect } };
};

export function wayItem(w: WayInMatches, ctx: ItemContext): LineupItem {
  return {
    key: w.key,
    type: w.type,
    side: sideOfThrows(w.throws),
    to: w.landPlace,
    from: w.throwPlace,
    start: toPx(ctx.config, w),
    land: toPx(ctx.config, w.land),
    meters: flightMeters(w),
    way: { technique: w.technique, pitch: w.pitch, yaw: w.yaw },
    techniques: [{ technique: w.technique, n: w.throws.length }],
    setpos: canTrain(w) ? setposCommand(w) : null,
    throws: itemThrows(w.throws, ctx),
    effect: effectOf(w.throws),
    clock: clockRange(w.throws),
    total: w.total,
    players: w.players.map((p) => ({ steamId: p.steamId, name: nameIn(ctx, p.steamId), n: p.n, knows: knowsIt(p, w), effect: p.judged > 0 ? { worked: p.worked, judged: p.judged } : null })),
    keep: worthKeeping(w),
    ...changeOf(w, ctx),
    inSet: ctx.inSet.has(w.key),
    mastered: ctx.mastered.has(w.key),
  };
}

export function mixedItem(m: MixedThrows, ctx: ItemContext): LineupItem {
  return {
    key: m.key,
    type: m.type,
    side: sideOfThrows(m.throws),
    to: m.landPlace,
    from: m.throwPlace,
    start: toPx(ctx.config, m.start),
    land: toPx(ctx.config, m.land),
    meters: null,
    way: null,
    techniques: m.techniques,
    setpos: null,
    throws: itemThrows(m.throws, ctx),
    effect: effectOf(m.throws),
    clock: clockRange(m.throws),
    total: { throws: m.throws.length, matches: new Set(m.throws.map((t) => t.matchId)).size },
    players: [{ steamId: m.steamId, name: nameIn(ctx, m.steamId), n: m.throws.length, knows: false, effect: null }],
    keep: false,
    ...changeOf(m, ctx),
    inSet: false,
    mastered: false,
  };
}

/** What to look at first: what works, what to change, what nobody can judge, the rest. */
const tier = (i: LineupItem) => (i.change > 0 ? 1 : !i.effect ? 2 : i.effect.worked * 2 >= i.effect.judged ? 0 : 3);
const share = (i: LineupItem) => (i.effect ? i.effect.worked / i.effect.judged : 0);

/** The best result first, "to change" next, then smokes and what doesn't work yet. */
export function byResult(items: readonly LineupItem[]): LineupItem[] {
  return [...items].sort(
    (a, b) =>
      tier(a) - tier(b) || share(b) - share(a) || (b.effect?.judged ?? 0) - (a.effect?.judged ?? 0) || Number(b.keep) - Number(a.keep) || b.throws.length - a.throws.length || b.total.throws - a.total.throws
  );
}

/** A lineup of the base: the throw itself, nobody's name. */
export function baseItem(l: Lineup, ctx: ItemContext, note?: string): LineupItem {
  return {
    key: l.key,
    type: l.type,
    side: l.side,
    to: l.landPlace,
    from: l.throwPlace,
    start: toPx(ctx.config, l),
    land: toPx(ctx.config, l.land),
    meters: flightMeters(l),
    way: { technique: l.technique, pitch: l.pitch, yaw: l.yaw },
    techniques: [{ technique: l.technique, n: l.samples }],
    setpos: canTrain(l) ? setposCommand(l) : null,
    throws: [],
    effect: null,
    clock: null,
    total: { throws: l.samples, matches: l.matches },
    pros: l.pros,
    own: l.own,
    players: [],
    keep: canTrain(l),
    change: 0,
    note,
    inSet: ctx.inSet.has(l.key),
    mastered: ctx.mastered.has(l.key),
  };
}

export interface SideChoice {
  value: string;
  label: string;
  active: boolean;
}

export interface ChosenSide {
  keep: (t: SeenThrow) => boolean;
  choices: SideChoice[];
  rivals: boolean;
}

const other = (side: FinalSide): FinalSide => (side === "CT" ? "T" : "CT");

/**
 * Whose throws to show: ours or the rivals', and in a match nobody of ours
 * played, one of the two lineups by its name, the winners first. `chosen` is
 * one match, or several with somebody of ours in each.
 */
export function chooseSide(chosen: SeenMatch[], who: string | undefined, label: { us: string; them: string }): ChosenSide {
  const only = chosen.length === 1 ? chosen[0] : null;
  const playersOf = (m: SeenMatch, side: FinalSide) => new Set([...m.sideOf].filter(([, s]) => s === side).map(([id]) => id));
  if (only && !only.ourSide) {
    const first = defaultLineup(only);
    const pick: FinalSide = who === "CT" || who === "T" ? who : first;
    const ids = playersOf(only, pick);
    return {
      keep: (t) => ids.has(t.steamId),
      choices: [first, other(first)].map((s) => ({ value: s, active: s === pick, label: only.lineupNames[s] })),
      rivals: false,
    };
  }
  const rivals = who === "them";
  // One match's rivals are those five wherever we met them; other rivals are somebody else.
  const five = rivals && only ? playersOf(only, other(only.ourSide!)) : null;
  const sideIn = new Map(chosen.map((m) => [m.id, m]));
  const ours = only && !rivals ? playersOf(only, only.ourSide!) : null;
  return {
    keep: (t) => {
      if (five) return five.has(t.steamId);
      const m = sideIn.get(t.matchId);
      if (m?.ourSide) return (m.sideOf.get(t.steamId) === m.ourSide) !== rivals;
      return ours?.has(t.steamId) ?? false;
    },
    choices: [
      { value: "us", label: label.us, active: !rivals },
      { value: "them", label: label.them, active: rivals },
    ],
    rivals,
  };
}

/** `who` for the list a lineup of a match is in, from who threw it there; ours (or the winners') when both sides did. */
export function whoThrew(match: SeenMatch, steamIds: readonly string[]): string | undefined {
  const first = match.ourSide ?? defaultLineup(match);
  const sides = steamIds.map((id) => match.sideOf.get(id));
  if (!sides.includes(other(first))) return undefined;
  return sides.includes(first) ? undefined : match.ourSide ? "them" : other(first);
}

/** The match's result as the screen tells it: ours first, else the winners'. */
export function matchScore(m: SeenMatch): string {
  const score = [m.scoreCT, m.scoreT];
  return ((m.ourSide ?? defaultLineup(m)) === "CT" ? score : score.reverse()).join(":");
}
