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
}

export const NO_LAYOUT: MapLayout = { labels: [], tags: [], tagBoxes: [] };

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
  return { tags, tagBoxes, labels: layZoneLabels(spots, labels, size, text, scene.placeAt, 1, { covered: [...covered, ...tagBoxes] }) };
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
  const inside = from.find((f) => f.place === place)?.here;
  const labels: ZoneLabel[] = [
    { key: place, value: inside ? String(inside) : "", strong: true, rank: "must" },
    ...from.flatMap((f): ZoneLabel[] => (f.place === null || f.place === place ? [] : [{ key: f.place, value: String(f.here), strong: false, rank: f.here >= MIN_SHOTS ? "must" : "last" }])),
  ];
  const areaAt = (x: number, y: number) => {
    const p = back({ x, y });
    return scene.placeAt(p.x, p.y);
  };
  return { ...NO_LAYOUT, labels: layZoneLabels(spots, labels, size, text, areaAt, camera.k, { blocked, covered }) };
}
