/**
 * Where everything written on the /heatmaps map goes. Worked out for the data
 * and the place the camera ends at; hovering, picking a shot and the camera's
 * way there only draw it again.
 */
import { regionAdds, type Balance, type RegionBalance, type ZoneDetail } from "@/lib/analysis/duel-zones";
import { balanceText, labelRank, layTags, layZoneLabels, RING, type Camera, type LaidLabel, type RegionTag, type TextStyle, type ZoneLabel } from "@/lib/canvas/zone-balance";
import type { Box } from "@/lib/canvas/zone-regions";
import type { ZoneScene } from "./zone-scene";

type Point = { x: number; y: number };

/** Kills from a position before its label comes before the others. */
const MIN_SHOTS = 2;

export interface MapLayout {
  labels: LaidLabel[];
  tags: RegionTag[];
  tagBoxes: Box[];
  /** Some number has a "+3": kills from positions over or under that one. */
  over: boolean;
}

export const NO_LAYOUT: MapLayout = { labels: [], tags: [], tagBoxes: [], over: false };

export const canvasOf = (camera: Camera) => (p: Point): Point => ({ x: (p.x - camera.x) * camera.k, y: (p.y - camera.y) * camera.k });
export const mapOf = (camera: Camera) => (p: Point): Point => ({ x: p.x / camera.k + camera.x, y: p.y / camera.k + camera.y });

interface Frame {
  scene: ZoneScene;
  /** Where the camera stops. */
  camera: Camera;
  size: number;
  text: TextStyle;
  /** The buttons and the floor's name, canvas units. */
  covered: Box[];
}

export const balanceLabel = (z: { place: string; wins: number; losses: number; verdict: ZoneLabel["verdict"] }, scene: ZoneScene): ZoneLabel => ({
  key: z.place,
  value: balanceText(z.wins, z.losses),
  strong: z.verdict !== null,
  rank: labelRank(z.wins + z.losses),
  verdict: scene.areas.some((a) => a.key === z.place) ? null : z.verdict,
});

/** All positions with their share, and the regions whose colour adds something. `small`: positions with 1–3 duels wait for a closer look. */
export function layBalance(
  { scene, size, text, covered }: Frame,
  { balance, regions, spots, small, regionName }: { balance: Balance; regions: readonly RegionBalance[]; spots: ReadonlyMap<string, Point>; small: boolean; regionName: (r: RegionBalance) => string }
): MapLayout {
  const labels = [...balance.zones]
    .sort((a, b) => b.wins + b.losses - a.wins - a.losses)
    .flatMap((z) => (z.place === null || (small && labelRank(z.wins + z.losses) === "last") ? [] : [balanceLabel({ ...z, place: z.place }, scene)]));
  const tags = regions.flatMap((r): RegionTag[] => {
    const area = scene.regions.find((a) => a.region === r.region);
    return area && r.verdict && regionAdds(r) ? [{ area, verdict: r.verdict, text: `${regionName(r)} ${balanceText(r.wins, r.losses)}` }] : [];
  });
  const tagBoxes = layTags(tags, labels.flatMap((l) => spots.get(l.key) ?? []), covered, size, text, scene.regionAt);
  const verdicts = new Map(balance.zones.map((z) => [z.place, z.verdict]));
  const coloured = (key: string) => !!verdicts.get(key);
  return { ...NO_LAYOUT, tags, tagBoxes, labels: layZoneLabels(spots, labels, size, text, scene.placeAt, 1, { covered: [...covered, ...tagBoxes], coloured }) };
}

/** An opened position and where it is hit from. `shotEnds`: kept clear, `reach` around each. */
export function layZone({ scene, camera, size, text, covered }: Frame, { place, from, shotEnds, reach }: { place: string; from: ZoneDetail["from"]; shotEnds: readonly Point[]; reach: number }): MapLayout {
  const see = canvasOf(camera);
  const back = mapOf(camera);
  const spots = new Map([...scene.spots].map(([key, p]) => [key, see(p)]));
  const blocked = shotEnds.map((p): Box => {
    const { x, y } = see(p);
    return [x - reach, y - reach, x + reach, y + reach];
  });
  const own = spots.get(place);
  if (own && !scene.areas.some((a) => a.key === place)) {
    // Over the ring, not in it: the shots end there.
    const r = RING * camera.k + 3 * text.px;
    blocked.push([own.x - r, own.y - r, own.x + r, own.y + r]);
    spots.set(place, { x: own.x, y: own.y - r - 14 * text.px });
  }
  // One unit on this map: kills from there. The share of duels won is in the column.
  const here = new Map(from.flatMap((f) => (f.place === null ? [] : [[f.place, f.here] as const])));
  const lay = (over: ReadonlyMap<string, number>) => {
    const keys = [...new Set([place, ...here.keys(), ...over.keys()])].filter((key) => key === place || !hidden.has(key));
    const labels = keys.map((key): ZoneLabel => {
      const [n, more] = [here.get(key) ?? 0, over.get(key) ?? 0];
      return { key, value: [n > 0 && n, more > 0 && `+${more}`].filter(Boolean).join(""), strong: key === place, sure: key === place || more > 0, rank: key === place || more > 0 || n >= MIN_SHOTS ? "must" : "last" };
    });
    return layZoneLabels(spots, labels, size, text, areaAt, camera.k, { blocked, covered });
  };
  const hidden = new Set<string>();
  const areaAt = (x: number, y: number) => {
    const p = back({ x, y });
    return scene.placeAt(p.x, p.y);
  };
  // A position with no area of its own (Hut Roof over A) and no room for its label counts in the one it is over: "11+5".
  const over = new Map<string, number>();
  let labels = lay(over);
  for (const key of here.keys()) {
    const spot = scene.spots.get(key);
    const cover = spot && scene.placeAt(spot.x, spot.y);
    if (key === place || !cover || cover === key || labels.some((l) => l.item.key === key)) continue;
    hidden.add(key);
    over.set(cover, (over.get(cover) ?? 0) + here.get(key)!);
  }
  if (over.size > 0) labels = lay(over);
  return { ...NO_LAYOUT, labels, over: over.size > 0 };
}
