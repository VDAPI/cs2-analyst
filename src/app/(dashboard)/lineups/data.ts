import { canTrain, setposCommand, type Lineup } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { SeenMatch } from "@/lib/lineups/load";
import { clockRange, effectOf, worthKeeping, type MixedThrows, type SeenThrow, type WayInMatches } from "@/lib/lineups/view";
import type { FinalSide } from "@/lib/team/roster";
import type { ItemThrow, LineupItem, Px } from "@/components/lineups/types";

export interface ItemContext {
  config: RadarConfig | null;
  names: ReadonlyMap<string, string>;
  mastered: ReadonlySet<string>;
  inSet: ReadonlySet<string>;
}

export const toPx = (config: RadarConfig | null, p: Point3): Px => {
  const { x, y } = makeWorldToCanvas(config, 1024)(p.x, p.y, p.z);
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
};

const nameIn = (ctx: ItemContext, id: string) => ctx.names.get(id) ?? "?";

const itemThrows = (throws: SeenThrow[], ctx: ItemContext): ItemThrow[] =>
  throws.map((t) => ({ matchId: t.matchId, round: t.round, tick: t.tick, clock: t.clock, steamId: t.steamId, name: nameIn(ctx, t.steamId), verdict: t.verdict, start: toPx(ctx.config, t) }));

const sideOfThrows = (throws: SeenThrow[]): LineupItem["side"] => (throws.every((t) => t.side === throws[0]?.side) ? (throws[0]?.side ?? "both") : "both");

export function wayItem(w: WayInMatches, ctx: ItemContext): LineupItem {
  return {
    key: w.key,
    type: w.type,
    side: sideOfThrows(w.throws),
    to: w.landPlace,
    from: w.throwPlace,
    start: toPx(ctx.config, w),
    land: toPx(ctx.config, w.land),
    way: { technique: w.technique, pitch: w.pitch, yaw: w.yaw },
    techniques: [{ technique: w.technique, n: w.throws.length }],
    setpos: canTrain(w) ? setposCommand(w) : null,
    throws: itemThrows(w.throws, ctx),
    effect: effectOf(w.throws),
    clock: clockRange(w.throws),
    total: w.total,
    players: w.players.map((p) => ({ ...p, name: nameIn(ctx, p.steamId) })),
    keep: worthKeeping(w),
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
    way: null,
    techniques: m.techniques,
    setpos: null,
    throws: itemThrows(m.throws, ctx),
    effect: effectOf(m.throws),
    clock: clockRange(m.throws),
    total: { throws: m.throws.length, matches: new Set(m.throws.map((t) => t.matchId)).size },
    players: [{ steamId: m.steamId, name: nameIn(ctx, m.steamId), n: m.throws.length }],
    keep: false,
    inSet: false,
    mastered: false,
  };
}

/** A lineup of the common base: the throw itself, nobody's name. */
export function baseItem(l: Lineup, ctx: ItemContext, note?: string): LineupItem {
  return {
    key: l.key,
    type: l.type,
    side: l.side,
    to: l.landPlace,
    from: l.throwPlace,
    start: toPx(ctx.config, l),
    land: toPx(ctx.config, l.land),
    way: { technique: l.technique, pitch: l.pitch, yaw: l.yaw },
    techniques: [{ technique: l.technique, n: l.samples }],
    setpos: canTrain(l) ? setposCommand(l) : null,
    throws: [],
    effect: null,
    clock: null,
    total: { throws: l.samples, matches: l.matches },
    pros: l.pros,
    players: [],
    keep: canTrain(l),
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

/**
 * Whose throws to show. "We" is the team's roster, or the viewer's own player's
 * side; in a match without either, the two sides go by their score and a name.
 */
export function chooseSide(chosen: SeenMatch[], who: string | undefined, names: ReadonlyMap<string, string>, label: { us: string; them: string }): { keep: (t: SeenThrow) => boolean; choices: SideChoice[] } {
  const only = chosen.length === 1 ? chosen[0] : null;
  if (only && !only.ourSide) {
    const score: Record<FinalSide, number> = { CT: only.scoreCT, T: only.scoreT };
    const pick: FinalSide = who === "CT" || who === "T" ? who : score.T > score.CT ? "T" : "CT";
    const players = (s: FinalSide) => [...only.sideOf].filter(([, side]) => side === s).map(([id]) => id);
    const ids = new Set(players(pick));
    return {
      keep: (t) => ids.has(t.steamId),
      choices: (["CT", "T"] as const)
        .map((s) => ({ value: s, active: s === pick, score: score[s], label: `${score[s]} · ${names.get(players(s)[0]) ?? s}` }))
        .sort((a, b) => b.score - a.score),
    };
  }
  const known = chosen.filter((m) => m.ourSide);
  if (known.length === 0) return { keep: () => true, choices: [] };
  const them = who === "them";
  const ids = new Set(known.flatMap((m) => [...m.sideOf].filter(([, side]) => (side === m.ourSide) !== them).map(([id]) => id)));
  const chosenSides = new Map(known.map((m) => [m.id, m]));
  return {
    keep: (t) => {
      const m = chosenSides.get(t.matchId);
      // In the matches on screen by side; elsewhere the same players.
      return m ? (m.sideOf.get(t.steamId) === m.ourSide) !== them : ids.has(t.steamId);
    },
    choices: [
      { value: "us", label: label.us, active: !them },
      { value: "them", label: label.them, active: them },
    ],
  };
}
