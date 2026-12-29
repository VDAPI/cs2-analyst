/**
 * A map's table (`MapLanes`) worked out from its zone proposals: every callout
 * the game uses takes the CT position, the lanes and, when one zone covers
 * most of it, the name of the zones it lies under. The proposals stay the one
 * place where this knowledge is written down; nothing here is drawn or saved.
 *
 * Pure module, covered by `npm run test:team`.
 */
import { humanizePlace, PLACE_CELL, type PlaceCell } from "@/lib/analysis/places";
import { siteOfPlace } from "@/lib/analysis/sites";
import { placeKey, type MapLanes, type Site } from "./map-lanes";
import type { ZoneProposal } from "./zone-proposals";
import { withZones } from "./zones";

/** Of the time players spent at a callout: this much has to be under zones at all … */
const MIN_COVERED = 0.3;
/** … and this much under one name for the callout to take it. */
const MIN_NAME = 0.55;

/** The answer most of the covered samples give; "" also is one ("no lane"). */
function majority(votes: Map<string, number>): string {
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

export function deriveLanes(map: string, cells: PlaceCell[], proposals: ZoneProposal[]): MapLanes | null {
  if (cells.length === 0 || proposals.length === 0) return null;
  const byId = new Map(proposals.map((p) => [String(p.id), p]));
  const zoneAt = withZones(proposals.map((p) => ({ ...p, id: String(p.id), name: String(p.id) })), () => null, map);
  const places = new Map<string, { human: string; all: number; covered: number; name: Map<string, number>; ctSpot: Map<string, number>; laneA: Map<string, number>; laneB: Map<string, number> }>();
  for (const c of cells) {
    const human = humanizePlace(c.place);
    const e = places.get(placeKey(human)) ?? { human, all: 0, covered: 0, name: new Map(), ctSpot: new Map(), laneA: new Map(), laneB: new Map() };
    places.set(placeKey(human), e);
    // Four points of a cell: a zone's border often runs through it.
    for (const dx of [0.25, 0.75])
      for (const dy of [0.25, 0.75]) {
        e.all += c.count;
        const zone = byId.get(zoneAt({ x: (c.cx + dx) * PLACE_CELL, y: (c.cy + dy) * PLACE_CELL, z: (c.cz + 0.5) * PLACE_CELL }) ?? "");
        if (!zone) continue;
        e.covered += c.count;
        for (const field of ["name", "ctSpot", "laneA", "laneB"] as const) e[field].set(zone[field], (e[field].get(zone[field]) ?? 0) + c.count);
      }
  }
  const order = (field: "ctSpot" | "laneA" | "laneB") => [...new Set(proposals.map((p) => p[field]).filter(Boolean))].map((name) => ({ name, places: [] as string[] }));
  const out: MapLanes = { names: {}, ctSpots: order("ctSpot"), lanes: { A: order("laneA"), B: order("laneB") }, lastLane: true };
  const join = (groups: Array<{ name: string; places: string[] }>, name: string, key: string) => groups.find((g) => g.name === name)?.places.push(key);
  for (const [key, e] of places) {
    const site: Site | null = siteOfPlace(e.human);
    if (site) {
      join(out.ctSpots, site, key);
      continue;
    }
    if (e.covered < e.all * MIN_COVERED) continue;
    const name = majority(e.name);
    if ((e.name.get(name) ?? 0) >= e.all * MIN_NAME) out.names[key] = name;
    join(out.ctSpots, majority(e.ctSpot), key);
    join(out.lanes.A, majority(e.laneA), key);
    join(out.lanes.B, majority(e.laneB), key);
  }
  return out;
}
