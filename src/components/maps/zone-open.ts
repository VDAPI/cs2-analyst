import type { Region, RegionBalance } from "@/lib/analysis/duel-zones";

/**
 * Which regions of the list are open. The panels' cookie only knows "shut"
 * ids, while a region starts open just when something in it has a colour. So a
 * viewer's choice against that start is an id of its own, and the later of the
 * two counts. Pure, covered by `npm run test:heatmaps`.
 */
const idFor = (region: Region, open: boolean) => `heatmapy.rejon-${region.toLowerCase()}${open ? "-otwarty" : ""}`;

export const startsOpen = (r: Pick<RegionBalance, "verdict" | "zones">) => r.verdict !== null || r.zones.some((z) => z.verdict !== null);

/** `kept`: ids in the cookie, oldest first. */
export function regionOpen(kept: readonly string[], region: Region, start: boolean): boolean {
  const [open, shut] = [true, false].map((v) => kept.lastIndexOf(idFor(region, v)));
  return open === shut ? start : open > shut;
}

/** The one id to add to the cookie, or take out of it, so that the region opens or shuts. */
export function regionToggleId(kept: readonly string[], region: Region, start: boolean): string {
  const now = regionOpen(kept, region, start);
  const [mine, back] = [idFor(region, now), idFor(region, !now)];
  return kept.includes(mine) && (kept.includes(back) || start === !now) ? mine : back;
}
