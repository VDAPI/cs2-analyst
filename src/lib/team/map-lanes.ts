/**
 * How players name a map, on top of the demo's callouts (Valve place names,
 * humanized by src/lib/analysis/places.ts): short names ("Window", "Con"),
 * the CT positions a team splits the map into, and the lanes Ts take into
 * each bombsite. The team breakdown uses them to say "Split A: 3 Con,
 * 2 Ramp" and "B: x · Short: y · Window: z · Con: v · A: w".
 *
 * Mirage, Nuke and Inferno have a table here; other maps get theirs from the
 * zone proposals once a demo has taught us the game's names there
 * (map-lanes-derive.ts), and keep the raw callouts until then. Bombsites are
 * "A" and "B" everywhere (`SITES`).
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

/**
 * What zone-proposals/de_inferno.json says about its ground, told by the
 * game's own names (map-lanes-derive.ts compares the two in the tests).
 */
const INFERNO: MapLanes = {
  names: {
    middle: "Mid",
    topofmid: "Top Mid",
    secondmid: "Alt mid",
    apartments: "Apps",
    // The street in front of B: Construction, Garden and CT.
    ruins: "CT",
  },
  ctSpots: [
    { name: "A", places: ["bombsitea"] },
    { name: "Pit", places: ["pit"] },
    { name: "Apps", places: ["apartments", "balcony"] },
    { name: "Short", places: ["topofmid", "quad"] },
    { name: "Arch", places: ["arch", "library"] },
    { name: "Banana", places: ["banana"] },
    { name: "B", places: ["bombsiteb", "ruins"] },
  ],
  lanes: {
    A: [
      { name: "Apps", places: ["apartments", "balcony"] },
      { name: "Mid", places: ["middle", "topofmid"] },
      { name: "Short", places: ["quad"] },
      { name: "Arch", places: ["arch", "library"] },
    ],
    B: [
      { name: "Banana", places: ["banana"] },
      { name: "CT", places: ["ruins", "ctspawn"] },
    ],
  },
  lastLane: true,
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
      { name: "Ramp", places: ["ramp", "control", "trophy"] },
      { name: "Secret", places: ["secret", "tunnels", "observation", "decon"] },
      { name: "Vents", places: ["vents"] },
      { name: "Outside", places: ["outside", "silo", "garage"] },
    ],
  },
  // Tunnels and the rooms along it lie behind Secret and behind Vents alike.
  pass: ["lobby", "outside", "tunnels", "observation", "decon", "window", "doubledoors", "backvents"],
  lastLane: true,
  // One shaft: the hole on A at the top, the room behind B at the bottom.
  floors: {
    "vents/upper": { ctSpot: "A", laneA: "Vents", laneB: "Vents" },
    "vents/lower": { ctSpot: "B", laneA: "Vents", laneB: "Vents" },
  },
};

const BUILT_IN: Record<string, MapLanes> = { de_mirage: MIRAGE, de_nuke: NUKE, de_inferno: INFERNO };
/** A map without a table of its own gets one worked out from the zone proposals (map-lanes-load.ts). */
export const hasTable = (map: string) => map in BUILT_IN;

/** How a team talks about a map: "2 A, 2 Outside, 1 Ramp", "z Lobby". */
interface MapTalk {
  /**
   * The parts a CT setup is told in, in order, each with the CT positions in
   * it and the callouts off every position that still belong there. `side` is
   * the bombsite it guards, "mid" for what lies between.
   */
  zones: Array<{ name: string; side: Site | "mid"; spots: string[]; places?: string[] }>;
  /** Lanes that are two doors of one room, or two ways out of one: going through both is not a split. */
  rooms?: Record<string, string>;
  /** Ts take mid all the way to the site, so it is a way in like any other. */
  midLane?: boolean;
}

const TALK: Record<string, MapTalk> = {
  de_mirage: {
    zones: [
      { name: "A", side: "A", spots: ["A"], places: ["tramp", "palace", "palaceinterior", "palacealley"] },
      { name: "Mid", side: "mid", spots: ["Con", "Window", "Short"], places: ["topofmid"] },
      { name: "B", side: "B", spots: ["B"], places: ["house", "backalley", "sidealley"] },
    ],
    // Underpass comes out at the bottom of Short.
    rooms: { Underpass: "Short" },
  },
  // Outside is no mid, and B is held from Ramp.
  de_nuke: {
    zones: [
      { name: "A", side: "A", spots: ["A"], places: ["lobby", "squeaky", "vending"] },
      { name: "Outside", side: "mid", spots: ["Outside"], places: ["silo", "roof", "ctspawn", "tspawn"] },
      { name: "Ramp", side: "B", spots: ["Ramp"], places: ["trophy"] },
      { name: "B", side: "B", spots: ["B"] },
    ],
    rooms: { Hut: "Lobby", Squeaky: "Lobby" },
  },
  // Nobody stays between the sites: whoever isn't on Banana or B plays A.
  de_inferno: {
    zones: [
      { name: "A", side: "A", spots: ["A", "Pit", "Apps", "Short", "Arch"], places: ["ctspawn", "middle", "secondmid", "underpass", "backalley", "lowermid", "tspawn"] },
      { name: "B", side: "B", spots: ["Banana", "B"], places: ["tramp"] },
    ],
    rooms: { Short: "Mid", Long: "Mid", Arch: "Mid" },
    midLane: true,
  },
  de_dust2: {
    zones: [
      { name: "A", side: "A", spots: ["A", "Short", "Long"] },
      { name: "Mid", side: "mid", spots: ["Mid"] },
      { name: "B", side: "B", spots: ["B"] },
    ],
    rooms: { Doors: "Mid", Window: "Mid" },
  },
  de_ancient: {
    zones: [
      { name: "A", side: "A", spots: ["A", "Donut"] },
      { name: "Mid", side: "mid", spots: ["Mid"] },
      { name: "B", side: "B", spots: ["B", "Cave"] },
    ],
  },
  de_anubis: {
    zones: [
      { name: "A", side: "A", spots: ["A", "A Main"] },
      { name: "Mid", side: "mid", spots: ["Mid", "B Con"] },
      { name: "B", side: "B", spots: ["B"] },
    ],
  },
  de_cache: {
    zones: [
      { name: "A", side: "A", spots: ["A", "Highway"] },
      { name: "Mid", side: "mid", spots: ["Mid"] },
      { name: "B", side: "B", spots: ["B", "Checkers"] },
    ],
  },
};

const talk = (map: string): MapTalk | undefined => TALK[map.split("@")[0]];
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

/** A map's table with the admin's corrections on top of the built-in one (or `derived`), and the drawn zones on top of both. */
export function applyOverrides(map: string, overrides: CalloutOverride[], zones: ZoneOverride[] = [], derived?: MapLanes | null): MapLanes | null {
  const base = BUILT_IN[map] ?? derived;
  if (!base && overrides.length + zones.length === 0) return null;
  let lanes: MapLanes = base ? { ...base, names: { ...base.names } } : { names: {}, ctSpots: [], lanes: { A: [], B: [] } };
  const floors: Record<string, PlaceRole> = { ...base?.floors };
  /** A correction for the whole name counts on both floors. */
  const forget = (key: string) => FLOORS.forEach((level) => delete floors[`${key}/${level}`]);
  for (const o of overrides) {
    const key = placeKey(o.place);
    if (o.ctSpot != null || o.laneA != null || o.laneB != null) forget(key);
    if (o.name) lanes.names[key] = o.name;
    else if (o.name === "") delete lanes.names[key];
    lanes = withRole(lanes, key, o);
  }
  const pieces = new Map<string, ZoneOverride[]>();
  for (const z of zones) pieces.set(placeKey(z.name), [...(pieces.get(placeKey(z.name)) ?? []), z]);
  for (const [key, same] of [...pieces].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const table = roleIn(lanes, key);
    const below = { ...floors };
    forget(key);
    lanes.names[key] = same.map((z) => z.name).sort()[0];
    if (same.some((z) => z.level))
      for (const level of FLOORS) {
        const here = same.filter((z) => !z.level || z.level === level);
        // A floor nobody drew on keeps the meaning of the game's callout.
        floors[`${key}/${level}`] = here.length > 0 ? mergeRoles(here, table) : (below[`${key}/${level}`] ?? table);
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

/** Game names every player shortens the same way, whatever the map. */
const COMMON: Record<string, string> = { topofmid: "Top Mid", middle: "Mid", secondmid: "Alt mid", apartments: "Apps" };

/** The players' name for a callout on this map (the callout itself when unknown). Only for showing: compare the callouts. */
export function shortPlace(map: string, place: string): string {
  const key = placeKey(place);
  // "A site" is the report's own name for a spot without a callout: the same place as the callout "A".
  return mapLanes(map)?.names[key] ?? SITES[key] ?? COMMON[key] ?? place.replace(/^([AB]) site$/, "$1");
}

/**
 * Callouts past the point where the way still leads to both bombsites, where
 * the rest of the table doesn't say it: a CT position between the sites, a
 * name without a role.
 */
const SIDES: Record<string, Record<Site, string[]> & { open?: string[] }> = {
  de_mirage: {
    A: ["tramp", "palacealley", "palace", "palaceinterior", "scaffolding", "connector", "con", "jungle", "stairs"],
    B: ["catwalk", "short", "underpass"],
  },
  de_nuke: {
    A: ["squeaky", "hut", "hutroof", "mini"],
    B: ["trophy", "secret", "tunnels", "observation", "decon", "backvents"],
  },
  // From Arch a T can still turn into either bombsite there.
  de_inferno: { A: [], B: [], open: ["ctspawn"] },
  de_dust2: { A: [], B: ["uppertunnel", "uppertunnels"] },
};

/** Which bombsite a T at this callout is going for; null where both are still open. */
export function sideOfPlace(map: string, place: string, level?: string): Site | null {
  const key = placeKey(place);
  if (SITES[key]) return SITES[key] as Site;
  const listed = (["A", "B"] as const).find((site) => SIDES[map.split("@")[0]]?.[site].includes(key));
  if (listed) return listed;
  if (SIDES[map.split("@")[0]]?.open?.includes(key)) return null;
  // Rooms everybody walks through say nothing yet (Lobby on Nuke).
  const lanes = mapLanes(map);
  if (lanes?.pass?.includes(key)) return null;
  // A shaft between the floors leads to whichever bombsite he is climbing to.
  if (!level && lanes?.floors?.[`${key}/upper`]?.ctSpot !== lanes?.floors?.[`${key}/lower`]?.ctSpot) return null;
  const { ctSpot, laneA, laneB } = placeRole(map, place, level);
  const held = ctSpot === "A" || ctSpot === "B" ? ctSpot : talk(map)?.zones.find((z) => z.spots.includes(ctSpot))?.side;
  if (held === "A" || held === "B") return held;
  const toA = laneA !== "" && laneA !== "Mid";
  const toB = laneB !== "" && laneB !== "Mid";
  return toA !== toB ? (toA ? "A" : "B") : null;
}

/** The part of a CT setup a callout belongs to ("A", "Outside", "Ramp"); null = none we know. */
export function ctZoneOf(map: string, place: string, level?: string): { name: string; side: Site | "mid" } | null {
  const zones = talk(map)?.zones;
  const spot = ctSpotOf(map, place, level);
  const key = placeKey(place);
  const zone = spot ? zones?.find((z) => z.spots.includes(spot)) : zones?.find((z) => z.places?.includes(key));
  if (zone) return { name: zone.name, side: zone.side };
  // A position the team named itself, or a map nobody described.
  return spot ? { name: spot, side: spot === "A" || spot === "B" ? spot : "mid" } : null;
}

/** The names of a setup's parts in the order a team says them. */
export const ctZoneOrder = (map: string): string[] => talk(map)?.zones.map((z) => z.name) ?? ["A", "B"];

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
  return entryOf(map, site, path)?.lane ?? null;
}

/**
 * `laneOf` as part of a play: `room` is what the team calls the way in (Hut
 * and Squeaky are both "Lobby"), `open` = he got no further than mid, which
 * says nothing about where he was going.
 */
export function entryOf(map: string, site: Site, path: string[]): { lane: string; room: string; open: boolean } | null {
  const lane = findLane(map, site, path);
  return lane ? { lane, room: talk(map)?.rooms?.[lane] ?? lane, open: lane === "Mid" && !talk(map)?.midLane } : null;
}

function findLane(map: string, site: Site, path: string[]): string | null {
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
    if (lane === "Mid" && !talk(map)?.midLane) weak ??= lane;
    else if (table?.pass?.some((p) => p === key || p === placeKey(lane))) weak = lane;
    else if (table?.lastLane) taken = lane;
    else return lane;
  }
  if (taken || !weak || weak === "Mid") return taken ?? weak;
  const end = path[path.length - 1];
  return SITES[placeKey(end)] === site || ctSpotOf(map, end) === site ? weak : null;
}
