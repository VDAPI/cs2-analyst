/**
 * Which part of the map a position belongs to: A, B, mid or the rest. One match
 * rarely has 10 duels in one position, but it does in a region. Asked in the
 * order a team would answer: the CT position and T lanes set on /callouts, the
 * position's own name, and only then the distance to the bombsites. Pure
 * module, covered by `npm run test:heatmaps`.
 */
import type { Region } from "./duel-zones";
import { siteOfPlace, zoneOf, type SiteCentres } from "./sites";

export interface RegionPlace {
  /** The name on the screen, and for a game callout its full one ("Bombsite A"). */
  name: string;
  callout?: string;
  ctSpot: string | null;
  laneA: string | null;
  laneB: string | null;
  /** Middle of the position, world units. */
  at: { x: number; y: number; z: number };
}

/** Bombsites closer than this lie one above the other (Nuke): distance says nothing there. */
const STACKED_SITES = 800;

const isMid = (s: string | null | undefined) => /\bmid(dle)?\b/i.test(s ?? "");
/** "A", "B Con", "Rampa A": a letter on its own. */
const letterIn = (s: string | null | undefined): "A" | "B" | null => (/(?:^|\s)([AB])(?:\s|$)/.exec(s ?? "")?.[1] as "A" | "B") ?? null;

/** What the position says about itself, null when it says nothing. */
function ownRegion(p: RegionPlace): Region | null {
  const site = siteOfPlace(p.callout) ?? letterIn(p.ctSpot);
  if (site) return site;
  if ([p.ctSpot, p.name, p.laneA, p.laneB].some(isMid)) return "mid";
  // Ts pass it on the way to one site only.
  if (!p.laneA !== !p.laneB) return p.laneA ? "A" : "B";
  return letterIn(p.name);
}

/** Region of every position by its name; null when the map's A and B can't both be told. */
export function placeRegions(places: readonly RegionPlace[], sites: SiteCentres): Record<string, Region> | null {
  const own = places.map(ownRegion);
  // A position without lanes goes with its CT position, when at least half of that one agrees.
  const bySpot = (spot: string): Region | null => {
    const mates = own.filter((_, i) => places[i].ctSpot === spot);
    return (["A", "B", "mid"] as const).find((r) => mates.filter((m) => m === r).length * 2 >= mates.length && mates.every((m) => m === null || m === r)) ?? null;
  };
  const apart = sites.A && sites.B && Math.hypot(sites.A.x - sites.B.x, sites.A.y - sites.B.y) > STACKED_SITES;
  const byDistance = (p: RegionPlace): Region | null => {
    if (!apart || /spawn/i.test(p.name)) return null;
    const near = zoneOf(p.at, null, sites);
    // "Between the sites" is not yet mid: a T-side street is there too.
    return near === "mid" ? null : near;
  };

  const found = new Map<string, Set<Region>>();
  places.forEach((p, i) => {
    const region = own[i] ?? (p.ctSpot ? bySpot(p.ctSpot) : null) ?? byDistance(p);
    const of = found.get(p.name) ?? new Set<Region>();
    found.set(p.name, of);
    if (region) of.add(region);
  });
  // One name on both sides of the map (Nuke's "Vents") belongs to neither.
  const regions = [...found].map(([name, of]): [string, Region] => [name, of.size === 1 ? [...of][0] : "rest"]);
  const known = new Set(regions.map(([, r]) => r));
  return known.has("A") && known.has("B") ? Object.fromEntries(regions) : null;
}
