/**
 * How players name a map, on top of the demo's callouts (Valve place names,
 * humanized by src/lib/analysis/places.ts): short names ("Window", "Con"),
 * the CT positions a team splits the map into, and the lanes Ts take into
 * each bombsite. The team breakdown uses them to say "Split A: 3 Con,
 * 2 Ramp" and "B: x · Short: y · Window: z · Con: v · A: w".
 *
 * Maps without a table (all but Mirage and Nuke) keep the raw callouts (still readable, just longer),
 * except the bombsites: "A" and "B" everywhere (`SITES`).
 */

export type CtSpot = string;
export type Site = "A" | "B";

export interface MapLanes {
  /** Display name per normalized callout (see `placeKey`). */
  names: Record<string, string>;
  /** CT positions in the order a team lists them, and the callouts each covers. */
  ctSpots: Array<{ name: CtSpot; places: string[] }>;
  /** T lanes into each site; which one a route took is up to `laneOf`. */
  lanes: Record<Site, Array<{ name: string; places: string[] }>>;
  /** Callouts and whole lanes everybody walks through: they count only when nothing else on the route did. */
  pass?: string[];
  /** Ts go in and out of the doors before the hit: the last lane on the route is the one they used. */
  lastLane?: boolean;
  /**
   * What a name means on one floor ("vents/lower"), when a drawn zone tells the
   * floors apart. The groups above hold what it means when the floor is unknown.
   */
  floors?: Record<string, PlaceRole>;
}

/** What a name says about a position; "" = nothing. */
export interface PlaceRole {
  ctSpot: CtSpot;
  laneA: string;
  laneB: string;
}

/**
 * "Palace Interior" → "palaceinterior", "Top of Mid" → "topofmid". Letters of
 * every alphabet count ("Łącznik" → "łącznik", "Окно" → "окно"): zones named
 * in Cyrillic used to share one empty key, and with it a CT position.
 */
export const placeKey = (place: string) => place.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const MIRAGE: MapLanes = {
  names: {
    ctspawn: "CT Spawn",
    tspawn: "T Spawn",
    bombsitea: "A",
    bombsiteb: "B",
    middle: "Mid",
    topofmid: "Top Mid",
    catwalk: "Short",
    snipersnest: "Window",
    ladder: "Ladder",
    connector: "Con",
    jungle: "Jungle",
    stairs: "Stairs",
    scaffolding: "Scaffold",
    tramp: "Rampa A",
    palace: "Palace",
    palaceinterior: "Palace",
    palacealley: "Rampa A",
    apartments: "B Apps",
    bapartments: "B Apps",
    house: "Apps (T)",
    // Two streets far apart: from T Spawn to Top Mid, and in front of B Apps.
    sidealley: "Side Alley",
    backalley: "Back Alley",
    underpass: "Underpass",
    shop: "Market",
    market: "Market",
    truck: "B (Van)",
  },
  ctSpots: [
    { name: "B", places: ["bombsiteb", "shop", "market", "truck", "apartments", "bapartments"] },
    { name: "Short", places: ["catwalk", "underpass"] },
    { name: "Window", places: ["snipersnest", "ladder", "middle"] },
    { name: "Con", places: ["connector", "jungle"] },
    { name: "A", places: ["bombsitea", "stairs", "scaffolding", "ctspawn"] },
  ],
  lanes: {
    A: [
      { name: "Rampa", places: ["tramp", "palacealley", "scaffolding"] },
      { name: "Palace", places: ["palace", "palaceinterior"] },
      { name: "Con", places: ["connector", "jungle", "stairs"] },
      { name: "Mid", places: ["middle", "topofmid", "snipersnest", "ladder"] },
    ],
    B: [
      { name: "B Apps", places: ["apartments", "bapartments"] },
      { name: "Short", places: ["catwalk"] },
      { name: "Underpass", places: ["underpass"] },
      { name: "Mid", places: ["middle", "topofmid"] },
      { name: "Market", places: ["shop", "market"] },
    ],
  },
};

/** The game's own names stay; zone-proposals/de_nuke.json says the same about them. */
const NUKE: MapLanes = {
  names: {},
  ctSpots: [
    { name: "A", places: ["bombsitea", "heaven", "hell", "rafters", "crane", "hut", "hutroof", "mini"] },
    { name: "Outside", places: ["outside", "garage", "secret", "catwalk", "lockerroom"] },
    { name: "Ramp", places: ["ramp", "control", "admin"] },
    { name: "B", places: ["bombsiteb", "tunnels", "decon", "observation", "vents"] },
  ],
  lanes: {
    A: [
      { name: "Hut", places: ["hut", "hutroof"] },
      { name: "Squeaky", places: ["squeaky"] },
      { name: "Mini", places: ["mini"] },
      { name: "Ramp", places: ["ramp", "control", "admin"] },
      { name: "Vents", places: ["vents"] },
      { name: "Lobby", places: ["lobby", "vending"] },
      { name: "Outside", places: ["outside", "silo", "garage", "lockerroom"] },
    ],
    B: [
      { name: "Ramp", places: ["ramp", "control"] },
      { name: "Secret", places: ["secret", "tunnels", "observation", "decon"] },
      { name: "Vents", places: ["vents"] },
      { name: "Outside", places: ["outside", "silo", "garage"] },
    ],
  },
  // Tunnels and the rooms along it lie behind Secret and behind Vents alike.
  pass: ["lobby", "outside", "tunnels", "observation", "decon", "window", "doubledoors", "backvents"],
  lastLane: true,
};

const BUILT_IN: Record<string, MapLanes> = { de_mirage: MIRAGE, de_nuke: NUKE };
/** Built-in tables with the admin's corrections applied (loadMapLanes). */
const MAPS: Record<string, MapLanes> = { ...BUILT_IN };

export const mapLanes = (map: string): MapLanes | null => MAPS[map] ?? null;

/**
 * What the lookups below take as `map` when a team has its own positions: one
 * team's table must not leak into another viewer's page.
 */
export const lanesKey = (map: string, teamId?: string) => (teamId ? `${map}@${teamId}` : map);

/** An admin correction of one callout (MapCallout row): null = built-in, "" = none. */
export interface CalloutOverride {
  place: string;
  name: string | null;
  ctSpot: string | null;
  laneA: string | null;
  laneB: string | null;
}

/** Move `key` into the group named `to` (created at the end), out of every other group. */
function regroup<T extends { name: string; places: string[] }>(groups: T[], key: string, to: string): T[] {
  const out = groups.map((g) => ({ ...g, places: g.places.filter((p) => p !== key) }));
  if (!to) return out;
  const target = out.find((g) => g.name === to);
  if (target) target.places.push(key);
  else out.push({ name: to, places: [key] } as T);
  return out;
}

/** A drawn zone as a callout of its own; `level` "" = every floor. */
export type ZoneOverride = PlaceRole & { name: string; level?: string };

const FLOORS = ["upper", "lower"] as const;
const LANE_FIELDS = [["laneA", "A"], ["laneB", "B"]] as const;

const nameIn = (groups: Array<{ name: string; places: string[] }>, key: string) => groups.find((g) => g.places.includes(key))?.name ?? "";
const roleIn = (lanes: MapLanes, key: string): PlaceRole => ({ ctSpot: nameIn(lanes.ctSpots, key), laneA: nameIn(lanes.lanes.A, key), laneB: nameIn(lanes.lanes.B, key) });

/**
 * One meaning for the pieces of a name, whatever order they come in. A piece
 * that says nothing takes nothing away from the others. Where they disagree
 * the map's own table decides; without it a route still has a lane, but a
 * defender's position stays unknown rather than wrong.
 */
function mergeRoles(pieces: PlaceRole[], table: PlaceRole): PlaceRole {
  const one = (field: keyof PlaceRole) => {
    const said = [...new Set(pieces.map((p) => p[field]).filter(Boolean))].sort();
    if (said.length > 1 && said.includes(table[field])) return table[field];
    return said.length > 1 && field === "ctSpot" ? "" : (said[0] ?? "");
  };
  return { ctSpot: one("ctSpot"), laneA: one("laneA"), laneB: one("laneB") };
}

function withRole(lanes: MapLanes, key: string, role: { [F in keyof PlaceRole]: string | null }): MapLanes {
  const out = { ...lanes, lanes: { ...lanes.lanes } };
  if (role.ctSpot != null) out.ctSpots = regroup(out.ctSpots, key, role.ctSpot);
  for (const [field, site] of LANE_FIELDS) {
    const lane = role[field];
    if (lane != null) out.lanes[site] = regroup(out.lanes[site], key, lane);
  }
  return out;
}

/** A map's table with the admin's corrections on top of the built-in one, and the drawn zones on top of both. */
export function applyOverrides(map: string, overrides: CalloutOverride[], zones: ZoneOverride[] = []): MapLanes | null {
  const base = BUILT_IN[map];
  if (!base && overrides.length + zones.length === 0) return null;
  let lanes: MapLanes = base ? { ...base, names: { ...base.names } } : { names: {}, ctSpots: [], lanes: { A: [], B: [] } };
  for (const o of overrides) {
    const key = placeKey(o.place);
    if (o.name) lanes.names[key] = o.name;
    else if (o.name === "") delete lanes.names[key];
    lanes = withRole(lanes, key, o);
  }
  const pieces = new Map<string, ZoneOverride[]>();
  for (const z of zones) pieces.set(placeKey(z.name), [...(pieces.get(placeKey(z.name)) ?? []), z]);
  const floors: Record<string, PlaceRole> = {};
  for (const [key, same] of [...pieces].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const table = roleIn(lanes, key);
    lanes.names[key] = same.map((z) => z.name).sort()[0];
    if (same.some((z) => z.level))
      for (const level of FLOORS) {
        const here = same.filter((z) => !z.level || z.level === level);
        // A floor nobody drew on keeps the meaning of the game's callout.
        floors[`${key}/${level}`] = here.length > 0 ? mergeRoles(here, table) : table;
      }
    lanes = withRole(lanes, key, mergeRoles(same, table));
  }
  return { ...lanes, floors };
}

/**
 * Make the lookups below use `lanes` for `map` (the server loads the admin's
 * corrections before rendering; see src/lib/team/map-lanes-load.ts).
 */
export function registerMapLanes(map: string, lanes: MapLanes | null) {
  if (lanes) MAPS[map] = lanes;
  else delete MAPS[map];
}

/** The bombsites have the same short name on every map, with or without a table. */
const SITES: Record<string, string> = { bombsitea: "A", bombsiteb: "B" };

/** The players' name for a callout on this map (the callout itself when unknown). Only for showing: compare the callouts. */
export function shortPlace(map: string, place: string): string {
  const key = placeKey(place);
  // "A site" is the report's own name for a spot without a callout: the same place as the callout "A".
  return mapLanes(map)?.names[key] ?? SITES[key] ?? place.replace(/^([AB]) site$/, "$1");
}

/**
 * The bombsite a T standing at a callout has gone for: past the point where
 * the way still leads to both. Names off these lists follow their CT position
 * ("Big Box" is part of Ramp), then the only site they are a lane to.
 */
const SIDES: Record<string, Record<Site, string[]>> = {
  de_mirage: {
    A: ["tramp", "palacealley", "palace", "palaceinterior", "scaffolding", "connector", "con", "jungle", "stairs"],
    B: ["apartments", "bapartments", "bapps", "catwalk", "short", "underpass", "shop", "market", "truck"],
  },
  de_nuke: {
    A: ["squeaky", "hut", "hutroof", "mini", "rafters", "heaven", "hell", "crane"],
    B: ["trophy", "ramp", "control", "secret", "tunnels", "observation", "decon", "backvents"],
  },
  de_inferno: {
    A: ["topofmid", "topmid", "apartments", "apps", "balcony", "pit", "quad", "arch", "library", "short", "long"],
    B: ["banana", "ruins", "ct"],
  },
};

/** Which bombsite a T at this callout is going for; null where both are still open. */
export function sideOfPlace(map: string, place: string, level?: string): Site | null {
  const key = placeKey(place);
  if (SITES[key]) return SITES[key] as Site;
  const sides = SIDES[map.split("@")[0]];
  const listed = (k: string) => (["A", "B"] as const).find((site) => sides?.[site].includes(k)) ?? null;
  if (listed(key)) return listed(key);
  // Rooms everybody walks through say nothing yet (Lobby on Nuke).
  if (mapLanes(map)?.pass?.includes(key)) return null;
  const { ctSpot, laneA, laneB } = placeRole(map, place, level);
  const spot = ctSpot === "A" || ctSpot === "B" ? ctSpot : listed(placeKey(ctSpot));
  const toA = laneA !== "" && laneA !== "Mid";
  const toB = laneB !== "" && laneB !== "Mid";
  return spot ?? (toA !== toB ? (toA ? "A" : "B") : null);
}

/** What a callout means on this map; `level` ("upper" / "lower") when the floor is known. */
export function placeRole(map: string, place: string, level?: string): PlaceRole {
  const lanes = mapLanes(map);
  if (!lanes) return { ctSpot: "", laneA: "", laneB: "" };
  const key = placeKey(place);
  return (level && lanes.floors?.[`${key}/${level}`]) || roleIn(lanes, key);
}

/** CT position a callout belongs to; null = off the usual positions (aggression, rotation). */
export const ctSpotOf = (map: string, place: string, level?: string): CtSpot | null => placeRole(map, place, level).ctSpot || null;

/**
 * The lane a T took into `site`: the first lane callout after leaving spawn
 * (the callout grid mislabels some cells next to a lane, e.g. Palace above
 * the top of Mirage's ramp, so the first lane is the one actually walked), or
 * the last one on a map of rooms (`lastLane`). Mid only counts when the route
 * never went further (Mid → Con is Con), a `pass` lane only when it also ended
 * on the site. Null when none of the route belongs to that site's lanes.
 */
export function laneOf(map: string, site: Site, path: string[]): string | null {
  const table = mapLanes(map);
  const lanes = table?.lanes[site];
  if (!lanes?.length) {
    // No table: the last callout before the site is the lane.
    const before = path.filter((p) => !/bombsite/i.test(p));
    return before[before.length - 1] ?? null;
  }
  const fromSpawn = path.slice(path.map(placeKey).lastIndexOf("tspawn") + 1);
  let taken: string | null = null;
  let weak: string | null = null;
  for (const place of fromSpawn) {
    const key = placeKey(place);
    const lane = nameIn(lanes, key);
    if (!lane) continue;
    if (lane === "Mid") weak ??= lane;
    else if (table?.pass?.some((p) => p === key || p === placeKey(lane))) weak = lane;
    else if (table?.lastLane) taken = lane;
    else return lane;
  }
  if (taken || !weak || weak === "Mid") return taken ?? weak;
  const end = path[path.length - 1];
  return SITES[placeKey(end)] === site || ctSpotOf(map, end) === site ? weak : null;
}
