/**
 * What to practise instead of a lineup that never works: another way onto the
 * same target that does work in the matches the viewer may see, else one the
 * base knows. No such thing = null, and the screen says that a new throw is needed.
 */
import type { PrismaClient } from "@prisma/client";
import { canTrain } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import { loadLineupBase, loadWays } from "./base";
import { loadSeenThrows } from "./load";
import { betterWay, effectOf, nearTarget, wayInMatches, type Effect, type SeenThrow, type Way } from "./view";

/** A row to be changed: a lineup, or one player's mix. */
export interface BadWay extends Pick<Way, "key" | "type" | "land"> {
  throws: readonly SeenThrow[];
}

export interface Better {
  way: Pick<Way, "key" | "type" | "landPlace" | "throwPlace">;
  /** Where it worked, the latest match; null = from the base, where nobody rates throws. */
  matchId: string | null;
  effect: Effect | null;
}

/** @param matchIds the matches the viewer may see, newest first */
export async function loadBetter(prisma: PrismaClient, userId: string, map: string, matchIds: string[], bad: readonly BadWay[], placeOf: (p: Point3) => string | null): Promise<Map<string, Better | null>> {
  if (bad.length === 0) return new Map();
  const groups = await prisma.lineupGroup.findMany({ where: { map, type: { in: [...new Set(bad.map((b) => b.type))] } }, select: { id: true, type: true, landX: true, landY: true, landZ: true } });
  const near = groups.filter((g) => bad.some((b) => b.type === g.type && nearTarget(b.land, { x: g.landX, y: g.landY, z: g.landZ }))).map((g) => g.id);
  const [throws, ways, base] = await Promise.all([loadSeenThrows(prisma, matchIds, near), loadWays(prisma, userId, map, near, placeOf), loadLineupBase(prisma, map, placeOf, userId)]);
  const all = new Set(matchIds);
  return new Map(
    bad.map((b): [string, Better | null] => {
      const sides = new Set(b.throws.map((t) => t.side));
      const seen = [...ways.values()].map((w) => wayInMatches(w, throws.filter((t) => t.groupId === w.key && sides.has(t.side)), all));
      const works = betterWay(b, seen);
      if (works) return [b.key, { way: works, matchId: matchIds.find((id) => works.throws.some((t) => t.matchId === id))!, effect: effectOf(works.throws) }];
      // Rated in our matches and not good enough there: no advice, however often it is thrown.
      const rated = new Set(seen.filter((w) => effectOf(w.throws)).map((w) => w.key));
      const known = base.find((l) => l.key !== b.key && l.type === b.type && canTrain(l) && !rated.has(l.key) && (l.side === "both" || sides.has(l.side)) && nearTarget(b.land, l.land));
      return [b.key, known ? { way: known, matchId: null, effect: null } : null];
    })
  );
}
