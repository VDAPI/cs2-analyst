/**
 * Ready-made zones with the names players use (/callouts), offered on the map
 * as a suggestion. They change nothing until someone accepts them: then they
 * become ordinary zones (MapZone, or TeamMapZone for a team).
 *
 * A zone somebody drew always comes first and keeps all of its ground. In the
 * analysis the smallest zone around a position wins, so `splitProposals` cuts a
 * proposal to the border of a drawn zone, or leaves it out of "accept" when it
 * is mostly the same ground. Accepting only ever adds rows.
 *
 * A zone has no height, the game's names do. So nothing is proposed where two
 * places lie one above the other on the same floor (Heaven and Hell on Nuke,
 * the Underpass tunnel on Mirage): those spots are left open for the game's names.
 *
 * Data: zone-proposals/<map>.json, imported below so the production build
 * bundles it. No file = no proposals.
 */
import { z } from "zod";
import ancient from "./zone-proposals/de_ancient.json";
import anubis from "./zone-proposals/de_anubis.json";
import cache from "./zone-proposals/de_cache.json";
import dust2 from "./zone-proposals/de_dust2.json";
import inferno from "./zone-proposals/de_inferno.json";
import mirage from "./zone-proposals/de_mirage.json";
import nuke from "./zone-proposals/de_nuke.json";
import { placeKey } from "./map-lanes";
import { zoneFields } from "./zone-schema";
import { crosses, eachCellIn, maskToPolygon, polygonMask, segmentDistance, stampLine, type Pt } from "@/lib/canvas/zone-mask";
import { insidePolygon, sameFloor, zoneArea, type Zone } from "./zones";

/** Raw files by map. */
const DATA: Record<string, unknown> = {
  de_ancient: ancient,
  de_anubis: anubis,
  de_cache: cache,
  de_dust2: dust2,
  de_inferno: inferno,
  de_mirage: mirage,
  de_nuke: nuke,
};

const proposalSchema = z.object({
  name: zoneFields.name,
  level: z.enum(["", "upper", "lower"]).default(""),
  points: zoneFields.points,
  ctSpot: zoneFields.ctSpot.default(""),
  laneA: zoneFields.laneA.default(""),
  laneB: zoneFields.laneB.default(""),
});

export type ZoneProposal = z.infer<typeof proposalSchema> & {
  /** Place in the map's file; stable while the file doesn't change. */
  id: number;
};

/** Why a proposal is left out, and the drawn zone in its way. */
export interface SkippedProposal {
  proposal: ZoneProposal;
  reason: "name" | "overlap";
  zone: string;
}

export interface ProposalSplit {
  ready: ZoneProposal[];
  skipped: SkippedProposal[];
}

/** Checked rows of one file; a broken entry is dropped, the rest stay. */
export function parseProposals(raw: unknown): ZoneProposal[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row, id) => {
    const parsed = proposalSchema.safeParse(row);
    return parsed.success ? [{ ...parsed.data, id }] : [];
  });
}

const parsedMaps = new Map<string, ZoneProposal[]>();

/** The proposals for a map ([] when there is no file). */
export function zoneProposals(map: string): ZoneProposal[] {
  let list = parsedMaps.get(map);
  if (!list) {
    list = parseProposals(DATA[map]);
    parsedMaps.set(map, list);
  }
  return list;
}

type Shape = { points: Array<[number, number]>; level?: string };

/** Neighbours drawn by hand always overlap a little; from this share it is the same ground. */
export const MAX_OVERLAP = 0.1;

type Bounds = [number, number, number, number];
const boundsCache = new WeakMap<Pt[], Bounds>();

/** [x0, y0, x1, y1] of a shape, worked out once: every proposal is compared with every zone. */
function boundsOf(pts: Pt[]): Bounds {
  let b = boundsCache.get(pts);
  if (!b) {
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    boundsCache.set(pts, (b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]));
  }
  return b;
}

/** Can two zones share ground at all? The cheap question before the grid. */
function mayShare(a: Shape, b: Shape): boolean {
  if (!sameFloor(a.level, b.level)) return false;
  const [p, q] = [boundsOf(a.points), boundsOf(b.points)];
  return p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
}

/** Shared ground of two zones as a share (0–1) of the smaller one, sampled on a 48×48 grid over it. */
export function overlapShare(a: Shape, b: Shape): number {
  if (!mayShare(a, b)) return 0;
  const [small, big] = zoneArea(a.points) <= zoneArea(b.points) ? [a, b] : [b, a];
  const [x0, y0, x1, y1] = boundsOf(small.points);
  const [w, h] = [x1 - x0, y1 - y0];
  const N = 48;
  let inside = 0;
  let shared = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = x0 + ((i + 0.5) / N) * w;
      const y = y0 + ((j + 0.5) / N) * h;
      if (!insidePolygon(x, y, small.points)) continue;
      inside++;
      if (insidePolygon(x, y, big.points)) shared++;
    }
  return inside === 0 ? 0 : shared / inside;
}

const samePoints = (a: Shape, b: Shape) => a.points.length === b.points.length && a.points.every((p, i) => p[0] === b.points[i][0] && p[1] === b.points[i][1]);

/** Do two zones share ground? A common border is not shared ground. */
export function shareGround(a: Shape, b: Shape): boolean {
  if (!mayShare(a, b)) return false;
  const edges = (pts: Pt[]) => pts.map((p, i): [Pt, Pt] => [p, pts[(i + 1) % pts.length]]);
  const [ea, eb] = [edges(a.points), edges(b.points)];
  const inside = (p: Pt, pts: Pt[], sides: Array<[Pt, Pt]>) => insidePolygon(p[0], p[1], pts) && sides.every(([u, v]) => segmentDistance(p, u, v) > 0.5);
  return (
    a.points.some((p) => inside(p, b.points, eb)) ||
    b.points.some((p) => inside(p, a.points, ea)) ||
    ea.some(([p, q]) => eb.some(([u, v]) => crosses(p, q, u, v))) ||
    overlapShare(a, b) > MAX_OVERLAP
  );
}

const CLIP_GRID = 512;

/**
 * A proposal cut to the borders of the drawn zones, a few units away from
 * them, or null when a drawn zone would still lose ground to it.
 */
export function clipToZones(proposal: ZoneProposal, zones: Zone[]): ZoneProposal | null {
  const touching = zones.filter((zone) => shareGround(proposal, zone));
  if (touching.length === 0) return proposal;
  const xs = proposal.points.map((p) => p[0]);
  const ys = proposal.points.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const cell = Math.max(2, Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) / (CLIP_GRID - 8));
  const toGrid = ([x, y]: Pt): Pt => [(x - x0) / cell + 4, (y - y0) / cell + 4];
  const outline = proposal.points.map(toGrid);
  const mask = polygonMask(outline, CLIP_GRID);
  for (const zone of touching) {
    const pts = zone.points.map(toGrid);
    eachCellIn(pts, CLIP_GRID, (i) => (mask.data[i] = 0));
    // The outline may move by 1.5 cells when it is simplified: keep that much clear.
    pts.forEach((p, i) => stampLine(mask, p, pts[(i + 1) % pts.length], 2.5, 0));
  }
  const cut = maskToPolygon(mask, outline);
  if (!cut) return null;
  const points = cut.corners.map((c): Pt => (c.prior >= 0 ? proposal.points[c.prior] : [Math.round((c.p[0] - 4) * cell + x0), Math.round((c.p[1] - 4) * cell + y0)]));
  const clipped = { ...proposal, points };
  const area = zoneArea(points);
  // A smaller drawn zone left in the middle wins its spot anyway.
  const safe = touching.every((zone) => zoneArea(zone.points) < area || !shareGround(clipped, zone));
  return safe && area > zoneArea(proposal.points) / 2 ? clipped : null;
}

/**
 * Which proposals can be accepted next to the zones already on the map. One
 * with a name that is taken, or that covers more than `MAX_OVERLAP` of itself
 * or of a drawn zone, is skipped; the rest are cut to the drawn zones
 * (`clipToZones`). One already accepted is in neither list and stops no other:
 * "Triple" can still be added after "A". Never changes `zones`.
 */
export function splitProposals(proposals: ZoneProposal[], zones: Zone[]): ProposalSplit {
  const accepted = new Set<ZoneProposal>();
  let drawn = zones;
  /** Take the accepted zones out until nothing changes: a cut proposal is recognised only next to the zones that cut it. */
  for (let before = -1; before !== accepted.size; ) {
    before = accepted.size;
    for (const p of proposals) {
      const namesakes = drawn.filter((zone) => placeKey(zone.name) === placeKey(p.name) && sameFloor(zone.level, p.level));
      if (accepted.has(p) || namesakes.length === 0) continue;
      let mine = namesakes.find((zone) => samePoints(zone, p));
      if (!mine) {
        const cut = clipToZones(p, drawn.filter((zone) => !namesakes.includes(zone)));
        mine = cut ? namesakes.find((zone) => samePoints(zone, cut)) : undefined;
      }
      if (!mine) continue;
      accepted.add(p);
      drawn = drawn.filter((zone) => zone !== mine);
    }
  }
  const byKey = new Map(drawn.map((zone) => [placeKey(zone.name), zone]));
  const out: ProposalSplit = { ready: [], skipped: [] };
  for (const proposal of proposals) {
    if (accepted.has(proposal)) continue;
    const named = byKey.get(placeKey(proposal.name));
    const covered = named ? undefined : drawn.find((zone) => overlapShare(proposal, zone) > MAX_OVERLAP);
    const cut = named || covered ? null : clipToZones(proposal, drawn);
    if (named) out.skipped.push({ proposal, reason: "name", zone: named.name });
    else if (cut) out.ready.push(cut);
    else out.skipped.push({ proposal, reason: "overlap", zone: (covered ?? drawn.find((zone) => shareGround(proposal, zone)))!.name });
  }
  return out;
}

/**
 * What a map still offers. A shared zone the team hid was a decision: the
 * proposal of that name on that floor doesn't come back through "accept all".
 */
export function openProposals(map: string, zones: Zone[], hidden: Array<Pick<Zone, "name" | "level">> = []): ProposalSplit {
  const kept = zoneProposals(map).filter((p) => !hidden.some((z) => placeKey(z.name) === placeKey(p.name) && sameFloor(z.level, p.level)));
  return splitProposals(kept, zones);
}

/** Body of POST …/zones/proposals: a map, and one proposal or (without `id`) every ready one. */
export const acceptSchema = z.object({ map: z.string().regex(/^[a-z0-9_]{1,40}$/), id: z.number().int().min(0).optional() }).strict();

/**
 * The rows accepting would add, from the zones on the map right now. A name in
 * two pieces (Underpass on Mirage, Ramp on two floors of Nuke) comes whole.
 */
export function acceptedRows(map: string, zones: Zone[], id?: number, hidden: Array<Pick<Zone, "name" | "level">> = []) {
  const { ready } = openProposals(map, zones, hidden);
  const picked = ready.find((p) => p.id === id);
  if (id != null && !picked) return [];
  return ready
    .filter((p) => !picked || placeKey(p.name) === placeKey(picked.name))
    .map((p) => ({ map, name: p.name, points: p.points, level: p.level, ctSpot: p.ctSpot, laneA: p.laneA, laneB: p.laneB }));
}

/** Body of DELETE …/zones/proposals: what one "accept" answered, sent back to take it back. */
export const undoSchema = z
  .object({ map: z.string().regex(/^[a-z0-9_]{1,40}$/), ids: z.array(z.string().min(1).max(40)).min(1).max(200), at: z.string().datetime() })
  .strict();

/**
 * Which rows "Cofnij" removes: the ones that accept added and nobody changed
 * since (accepting stamps them all with one `updatedAt`, any edit moves it).
 * Part of the query, so an edit made at the same moment is safe too.
 */
export const undoWhere = ({ map, ids, at }: z.infer<typeof undoSchema>) => ({ map, id: { in: ids }, updatedAt: new Date(at) });
