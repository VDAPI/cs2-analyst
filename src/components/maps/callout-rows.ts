/** The list on /callouts: one line per name, and how a T lane is written there and on the map. Pure module. */
import { placeKey } from "@/lib/team/map-lanes";
import type { Zone } from "@/lib/team/zones";
import type { CalloutPick, CalloutPlace } from "./callout-types";

type Lanes = { laneA: string; laneB: string };

/** T lanes as the map writes them: "Mid → A+B", "Con → A · Short → B"; "" without one. */
export function laneText(items: Lanes[]): string {
  const sites = new Map<string, Set<string>>();
  for (const { laneA, laneB } of items)
    for (const [lane, site] of [[laneA, "A"], [laneB, "B"]]) if (lane) sites.set(lane, (sites.get(lane) ?? new Set()).add(site));
  return [...sites].map(([lane, to]) => `${lane} → ${[...to].sort().join("+")}`).join(" · ");
}

export interface CalloutRow {
  key: string;
  name: string;
  /** The game's own word when the row is only its name and reads differently. */
  human: string;
  team: boolean;
  ctSpot: string;
  lanes: string;
  /** Every piece of the name, drawn zones first: a click goes to the next one. */
  picks: NonNullable<CalloutPick>[];
}

/** The game's names that no row has: their whole ground lies under other places, so only the list can offer them. */
export function namesWithoutField(rows: CalloutRow[], places: CalloutPlace[]): CalloutPlace[] {
  const known = new Set(rows.map((r) => r.key));
  return places
    .filter((p) => !known.has(placeKey(p.short)) && known.add(placeKey(p.short)))
    .sort((a, b) => a.short.localeCompare(b.short, "pl", { numeric: true }));
}

/** One alphabetical list of drawn zones and the game's names; pieces of one name share a row. */
export function calloutRows(zones: Zone[], places: CalloutPlace[]): CalloutRow[] {
  const byName = new Map<string, { zones: Zone[]; places: CalloutPlace[] }>();
  const at = (name: string) => {
    const key = placeKey(name);
    return byName.get(key) ?? byName.set(key, { zones: [], places: [] }).get(key)!;
  };
  for (const z of zones) at(z.name).zones.push(z);
  for (const p of places) at(p.short).places.push(p);
  return [...byName]
    .map(([key, row]): CalloutRow => {
      const [place] = row.places;
      const items = [...row.zones, ...row.places];
      return {
        key,
        name: row.zones[0]?.name ?? place.short,
        human: row.zones.length === 0 && place.human !== place.short ? place.human : "",
        team: row.zones.some((z) => z.team),
        ctSpot: [...new Set(items.map((i) => i.ctSpot).filter(Boolean))].join(" / "),
        lanes: laneText(items),
        picks: [...row.zones.map((z) => ({ kind: "zone" as const, id: z.id })), ...row.places.map((p) => ({ kind: "place" as const, raw: p.raw }))],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pl", { numeric: true }));
}
