/**
 * Ready-made zones with the names players use (/callouts), offered on the map
 * as a suggestion. They change nothing until someone accepts them: then they
 * become ordinary zones (MapZone, or TeamMapZone for a team).
 *
 * A zone somebody drew always comes first. In the analysis the smallest zone
 * around a position wins, so a proposal inside a drawn zone would take its
 * place: `splitProposals` leaves those out of "accept", and accepting only ever
 * adds rows.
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

/** Shared ground of two zones as a share (0–1) of the smaller one, sampled on a 48×48 grid over it. */
export function overlapShare(a: Shape, b: Shape): number {
  if (!sameFloor(a.level, b.level)) return 0;
  const [small, big] = zoneArea(a.points) <= zoneArea(b.points) ? [a, b] : [b, a];
  const xs = small.points.map((p) => p[0]);
  const ys = small.points.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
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

/**
 * Which proposals can be accepted next to the zones already on the map. One
 * with a name that is taken, or that covers more than `MAX_OVERLAP` of itself
 * or of a drawn zone, is skipped. One already accepted (same shape) is in
 * neither list. Never changes `zones`.
 */
export function splitProposals(proposals: ZoneProposal[], zones: Zone[]): ProposalSplit {
  const byKey = new Map(zones.map((zone) => [placeKey(zone.name), zone]));
  const out: ProposalSplit = { ready: [], skipped: [] };
  for (const proposal of proposals) {
    if (zones.some((zone) => samePoints(zone, proposal))) continue;
    const named = byKey.get(placeKey(proposal.name));
    const covered = named ? undefined : zones.find((zone) => overlapShare(proposal, zone) > MAX_OVERLAP);
    if (named) out.skipped.push({ proposal, reason: "name", zone: named.name });
    else if (covered) out.skipped.push({ proposal, reason: "overlap", zone: covered.name });
    else out.ready.push(proposal);
  }
  return out;
}

/** Body of POST …/zones/proposals: a map, and one proposal or (without `id`) every ready one. */
export const acceptSchema = z.object({ map: z.string().regex(/^[a-z0-9_]{1,40}$/), id: z.number().int().min(0).optional() }).strict();

/**
 * The rows accepting would add, from the zones on the map right now. A name in
 * two pieces (Underpass on Mirage, Ramp on two floors of Nuke) comes whole.
 */
export function acceptedRows(map: string, zones: Zone[], id?: number) {
  const { ready } = splitProposals(zoneProposals(map), zones);
  const picked = ready.find((p) => p.id === id);
  if (id != null && !picked) return [];
  return ready
    .filter((p) => !picked || placeKey(p.name) === placeKey(picked.name))
    .map((p) => ({ map, name: p.name, points: p.points, level: p.level, ctSpot: p.ctSpot, laneA: p.laneA, laneB: p.laneB }));
}
