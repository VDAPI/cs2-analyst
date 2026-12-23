/**
 * Names of the lineups on /lineups, "Smoke Outside #2": the same in the list,
 * on the map, in the team's set and in the base, whatever the filters.
 * Order: `numberLineups`.
 */
import type { PrismaClient } from "@prisma/client";
import type { GrenadeKind, Point3 } from "@/lib/analysis/utility";
import { numberLineups, type FirstRepeat, type LineupNames } from "./view";

/**
 * @param matchIds the viewer's matches, the team's first (`loadSeenMatches().order`), so teammates read the same numbers
 * @param others lineups to number after them: the base and the set
 */
export async function loadLineupNames(prisma: PrismaClient, matchIds: string[], placeOf: (p: Point3) => string | null, others: string[] = []): Promise<LineupNames> {
  const seen = await prisma.$queryRaw<Array<Omit<FirstRepeat, "place"> & Point3>>`
    WITH o AS (
      SELECT "groupId", "throwTick", array_position(${matchIds}::text[], "matchId") AS at,
             row_number() OVER (PARTITION BY "groupId" ORDER BY array_position(${matchIds}::text[], "matchId"), "throwTick", "steamId")::int AS n,
             COUNT(*) OVER (PARTITION BY "groupId", "matchId")::int AS here
      FROM "LineupGroupThrow" WHERE "matchId" = ANY(${matchIds}::text[])
    )
    SELECT g."id" AS key, g."type", o.at, o.here, o."throwTick" AS tick, g."landX" AS x, g."landY" AS y, g."landZ" AS z
    FROM o JOIN "LineupGroup" g ON g."id" = o."groupId" WHERE o.n = 2`;
  const known = new Set(seen.map((s) => s.key));
  const later = others.filter((id) => !known.has(id));
  const rest = later.length > 0 ? await prisma.lineupGroup.findMany({ where: { id: { in: later } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, type: true, landX: true, landY: true, landZ: true } }) : [];
  return numberLineups(
    seen.map((s) => ({ ...s, place: placeOf(s) })),
    rest.map((g) => ({ key: g.id, type: g.type as GrenadeKind, place: placeOf({ x: g.landX, y: g.landY, z: g.landZ }) }))
  );
}
